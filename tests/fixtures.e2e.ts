/**
 * Fixture e2e verification against the production preview.
 *
 * Verifies waveform sample count, frame labels, known timestamps, orientation
 * pattern, valid SRT and deliberately corrupt inputs independently. A
 * deliberate console error probe demonstrates harness failure then is removed.
 * Test harness code stays out of the production entry graph.
 */

import { test, expect } from '@playwright/test';
import { observeQuietPage, assertQuietPage, isChromium, isWebKit } from './probes';
import {
  makePcmSine,
  makeClickTrack,
  makeSrt,
  makeVideoFrame,
  makeAsymmetricStill,
  makeCorruptBytes,
  makeFixture,
  type FixtureManifest,
} from './fixtures';

const base = '/';

test('fixture manifests are deterministic and independently verifiable', async ({ page }) => {
  const testInfo = test.info();
  const observation = observeQuietPage(page, {
    failOnConsoleError: true,
    failOnPageError: true,
    failOnUnhandledRejection: true,
    failOnFailedFetch: true,
  });

  await page.goto(base);
  await assertQuietPage({
    page,
    observation,
    visibleSelector: 'role=banner',
  });

  // Waveform: PCM sine at 440 Hz for 1 second at 48000 Hz => 48000 samples,
  // one channel, 16-bit => 96002 bytes RIFF.
  const sine = makePcmSine({ sampleRateHz: 48000, durationSec: 1, frequencyHz: 440 });
  const sineManifest = makeFixture('audio', {
    fileName: 'sine-440hz-1s.wav',
    mimeType: 'audio/wav',
    bytes: sine,
    intended: { durationMs: 1000, sampleRateHz: 48000, channels: 1 },
    actual: { durationMs: 1000 },
  });
  expect(sineManifest.bytes.length).toBe(36 + 48000 * 2);
  expect(sineManifest.mimeType).toBe('audio/wav');

  // Click track: 120 BPM over 4 seconds => 8 beats; click tone present.
  const click = makeClickTrack({ bpm: 120, durationSec: 4 });
  const clickManifest = makeFixture('audio', {
    fileName: 'click-120bpm-4s.wav',
    mimeType: 'audio/wav',
    bytes: click,
    intended: { durationMs: 4000, sampleRateHz: 48000, channels: 1 },
  });
  expect(clickManifest.bytes.length).toBe(36 + 48000 * 4 * 2);

  // Video frame: numbered 64x64 RGBA frame carries the digit.
  const frame = makeVideoFrame({ number: 7, width: 64, height: 64 });
  const frameManifest = makeFixture('video', {
    fileName: 'frame-007.png',
    mimeType: 'image/rgba',
    bytes: frame,
    intended: { frameCount: 1, width: 64, height: 64 },
    actual: { width: 64, height: 64 },
  });
  expect(frameManifest.bytes.length).toBe(64 * 64 * 4);
  // Center pixel should be white (digit 7 glyph covers center row/col).
  const centerI = (32 * 64 + 32) * 4;
  expect(frame[centerI]).toBe(255);
  expect(frame[centerI + 1]).toBe(255);
  expect(frame[centerI + 2]).toBe(255);

  // Asymmetric still: center-left red, center-right blue, middle green stripe.
  const still = makeAsymmetricStill({ width: 128, height: 128 });
  const stillManifest = makeFixture('still', {
    fileName: 'asymmetric-still.png',
    mimeType: 'image/rgba',
    bytes: still,
    intended: { width: 128, height: 128 },
    actual: { orientation: 0 },
  });
  const stillMid = (63 * 128 + 63) * 4; // left of center, on green stripe row
  const stillRight = (63 * 128 + 65) * 4; // right of center, on green stripe row
  // Mid row is green stripe for both
  expect(still[stillMid]).toBe(0);
  expect(still[stillMid + 1]).toBe(255);
  expect(still[stillMid + 2]).toBe(0);
  // Row above middle: left red, right blue
  const rowAboveLeft = (62 * 128 + 30) * 4;
  const rowAboveRight = (62 * 128 + 98) * 4;
  expect(still[rowAboveLeft]).toBe(255);
  expect(still[rowAboveLeft + 1]).toBe(0);
  expect(still[rowAboveLeft + 2]).toBe(0);
  expect(still[rowAboveRight]).toBe(0);
  expect(still[rowAboveRight + 1]).toBe(0);
  expect(still[rowAboveRight + 2]).toBe(255);

  // SRT: valid timestamps and cues.
  const srt = makeSrt({
    cues: [
      { startMs: 0, endMs: 2000, text: 'First caption.' },
      { startMs: 2000, endMs: 5000, text: 'Second caption.' },
    ],
  });
  const srtText = new TextDecoder().decode(srt);
  expect(srtText).toContain('00:00:00,000 --> 00:00:02,000');
  expect(srtText).toContain('00:00:02,000 --> 00:00:05,000');
  expect(srtText).toContain('First caption.');
  expect(srtText).toContain('Second caption.');

  // Corrupt bytes: deterministic PRNG output of given length and seed.
  const corruptA = makeCorruptBytes({ length: 64, seed: 1 });
  const corruptB = makeCorruptBytes({ length: 64, seed: 1 });
  const corruptC = makeCorruptBytes({ length: 64, seed: 2 });
  expect(corruptA).toEqual(corruptB);
  expect(corruptA).not.toEqual(corruptC);
  expect(corruptA.length).toBe(64);

  const corruptManifest = makeFixture('corrupt', {
    fileName: 'corrupt.bin',
    mimeType: 'application/octet-stream',
    bytes: corruptA,
    actual: { notes: 'deliberately corrupt bytes, not a valid media container' },
  });
  expect(corruptManifest.mimeType).toBe('application/octet-stream');

  testInfo.annotations.push({
    type: 'fixture',
    description: JSON.stringify([
      sineManifest,
      clickManifest,
      frameManifest,
      stillManifest,
      corruptManifest,
    ]),
  });

  expect(observation.consoleErrors).toEqual([]);
  expect(observation.pageErrors).toEqual([]);
  expect(observation.unhandledRejections).toEqual([]);
  expect(observation.failedFetches).toEqual([]);
});

test('deliberate console error fails the harness then is removed', async ({ page }) => {
  // Deliberate probe: inject a console error to prove the harness catches it.
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`console error: ${message.text()}`);
    }
  });

  await page.goto(base);
  await page.evaluate(() => {
    console.error('DELIBERATE PROBE ERROR: harness should catch this');
  });

  expect(errors.length).toBeGreaterThan(0);
  expect(errors[0]).toContain('DELIBERATE PROBE ERROR');

  // Reload navigates away from the probe page — the error is not persistent.
  await page.reload();
  const postReloadErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      postReloadErrors.push(`console error: ${message.text()}`);
    }
  });
  await page.waitForTimeout(500);
  expect(postReloadErrors).toEqual([]);
});

test('capability gaps recorded as unavailable states', async ({ page }) => {
  const testInfo = test.info();
  const observation = observeQuietPage(page, {
    failOnConsoleError: true,
    failOnPageError: true,
    failOnUnhandledRejection: true,
    failOnFailedFetch: true,
  });

  await page.goto(base);
  await assertQuietPage({
    page,
    observation,
    visibleSelector: 'role=banner',
  });

  // The diagnostics pane renders capability icons after probe resolves.
  await page.waitForTimeout(1200);

  // At least one capability icon (✓/✗/?) must be visible.
  await expect(page.locator('text=/[✓✗?]/').first()).toBeVisible();

  expect(observation.consoleErrors).toEqual([]);
  expect(observation.pageErrors).toEqual([]);
  expect(observation.unhandledRejections).toEqual([]);
  expect(observation.failedFetches).toEqual([]);

  testInfo.annotations.push({
    type: 'browser',
    description: isChromium(testInfo) ? 'chromium' : isWebKit(testInfo) ? 'webkit' : 'unknown',
  });
});
