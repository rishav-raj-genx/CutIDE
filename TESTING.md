# CutIDE — Testing

This document records how media fixtures, browser probes and e2e journeys are
generated, executed and evidenced for CutIDE. It complements PROGRESS.md and
ARCHITECTURE.md.

## Fixture generation

Deterministic fixtures live in `tests/fixtures.ts` and are produced from pure
inputs (no real user footage, no provider requests, no bundled test assets):

- `makeVideoFrame({ width, height, number, baseColor })` — tiny numbered,
  color-coded RGBA frame; the ones digit is drawn as a white block glyph so
  frame labels are verifiable independent of timestamps.
- `makeAsymmetricStill({ width, height })` — left half red, right half blue,
  green horizontal stripe across the middle; orientation pattern detectable
  independently of metadata.
- `makePcmSine({ sampleRateHz, durationSec, frequencyHz, amplitude, channels })`
  — PCM16 sine-wave WAV bytes.
- `makeClickTrack({ sampleRateHz, durationSec, bpm, clickFreqHz, clickMs })` —
  click tone at regular BPM intervals.
- `makeSrt({ cues })` — timestamped SRT bytes from (startMs, endMs, text) cues.
- `makeCorruptBytes({ length, seed })` — deterministic PRNG corrupt bytes.
- `makeFixture(kind, options)` — assembles a `FixtureManifest` with `intended`
  (labels) and `actual` (observed keyframe/time intervals, orientation, codec,
  duration, notes) recorded separately so tests compare independently.

Fixture manifests are checked in tests via `tests/fixtures.e2e.ts` against the
production preview on loopback (`http://localhost:5173`).

## Browser probes

`tests/probes.ts` provides reusable Playwright helpers:

- `observeQuietPage(page, options)` — attaches observers for console errors,
  page errors, unhandled rejections and failed fetches; returns an
  `Observation` with captured arrays.
- `assertQuietPage({ page, observation, testInfo, visibleSelector })` —
  requires a nonzero assertion count (visible element) and fails on any
  unexpected error/rejection/fetch.
- `countMediaResources(page)` — counts video/audio/canvas elements.
- `measureTimingMs(action, runs)` — min/median/max timing over repeated runs.
- `cleanupSyntheticData(page)` — clears local/session storage.
- `isChromium(testInfo)` / `isWebKit(testInfo)` — project family detection.

## Playwright configuration

`playwright.config.ts`:

- `testDir: ./tests`, `testMatch: **/*.e2e.ts` (Vitest never collects these).
- `baseURL: http://localhost:5173` (loopback production preview).
- Isolated storage: `tests/isolated-storage.json`.
- `trace: retain-on-failure`.
- Projects: Chromium (`Desktop Chrome`) and WebKit (`Desktop Safari`).
- `webServer`: `vite preview --port 5173`, `reuseExistingServer` off in CI.

## Running the full verification chain

```
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/vitest run
./node_modules/.bin/vite build
./node_modules/.bin/playwright test
```

The combined `pnpm build` script is `tsc --noEmit && vite build`.

Missing engines can be installed with:

```
./node_modules/.bin/playwright install chromium webkit
```

Browser revisions must match `@playwright/test` 1.66.1 (installed
chromium-headless-shell v1260, webkit v2413). The harness WebKit is
distinguished from installed Safari; WebKit alone does not prove Safari.

## Real Safari instructions

Final sign-off requires real Chrome, Edge and modern Safari on macOS:

1. Build production: `./node_modules/.bin/vite build`.
2. Serve on loopback: `./node_modules/.bin/vite preview --port 5173`.
3. Open `http://localhost:5173` in Safari.
4. Check keyboard navigation, screen reader names, reduced motion, narrow
   layout (320 px) and capability diagnostics pane.
5. Record actual browser/build, OS, chip, power mode, viewport, capability
   path, errors and fallback behavior.
6. Never treat a zero-test exit or harness WebKit as proof of live Safari
   behavior.

## Fixture evidence format

Each fixture manifest records:

- `kind`: video | audio | still | srt | corrupt
- `fileName`, `mimeType`, `bytes` (deterministic)
- `intended`: durationMs, frameCount, width, height, sampleRateHz, channels,
  timestampsMs (labels only)
- `actual`: keyframeIntervalsMs, timeIntervalsMs, orientation, durationMs,
  codec, notes (observed independently)

Codec gaps are captured as capability results (`CapabilityState`:
`available` | `unavailable` | `unknown` with `reason`) from
`src/capabilities.ts` — presence is distinguished from tested configuration and
permission.

## Hardware evidence format

For resource protocol runs record: 60 s settled idle, 5 min 1080p30 linked
playback, 100 rapid seeks, layered 4K trial (capable hardware), single and
four-item export, then 60 s idle; repeat three times with identical assets and
power settings. Compare against paused baseline and unedited native playback.
Report method, per-trial extremes and medians; observed CPU, GPU, memory and
thermal pressure. Do not infer temperature from elapsed time.

## Independence rules

- Test harness code stays out of the production entry graph (only `*.e2e.ts`
  imports `tests/probes.ts` and `tests/fixtures.ts`).
- No production debug globals.
- No real user footage or provider requests.
- Fixture results are distinct from live results; capabilities are probed,
  not assumed.
- Deliberate failures (console error, corrupt input) are verified to fail the
  harness then removed/reverted.
