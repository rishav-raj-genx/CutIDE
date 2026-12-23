/**
 * Deterministic media fixtures for CutIDE tests.
 *
 * Generates tiny numbered/color-coded video frames, an asymmetric still, PCM
 * sine and click-track WAV, timestamped SRT and corrupt bytes from purely
 * deterministic inputs. No production debug globals, no bundled test assets,
 * no real user footage, no provider requests.
 */

import type { AudioCodec, VideoCodec } from 'mediabunny';

export type FixtureKind = 'video' | 'audio' | 'still' | 'srt' | 'corrupt';

export interface FixtureManifest {
  readonly kind: FixtureKind;
  readonly fileName: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
  readonly intended: {
    readonly durationMs?: number;
    readonly frameCount?: number;
    readonly width?: number;
    readonly height?: number;
    readonly sampleRateHz?: number;
    readonly channels?: number;
    readonly timestampsMs?: readonly number[];
  };
  readonly actual: {
    readonly keyframeIntervalsMs?: readonly number[];
    readonly timeIntervalsMs?: readonly number[];
    readonly orientation?: number;
    readonly durationMs?: number;
    readonly codec?: string;
    readonly notes?: string;
  };
}

function u8(length: number): Uint8Array {
  return new Uint8Array(length);
}

function writeString(buffer: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    buffer[offset + i] = text.charCodeAt(i);
  }
}

function writeU16LE(buffer: Uint8Array, offset: number, value: number): void {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >> 8) & 0xff;
}

function writeU32LE(buffer: Uint8Array, offset: number, value: number): void {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >> 8) & 0xff;
  buffer[offset + 2] = (value >> 16) & 0xff;
  buffer[offset + 3] = (value >>> 24) & 0xff;
}

/**
 * Build a tiny numbered, color-coded RGBA video frame.
 *
 * The frame is filled with `baseColor` and carries a centered white number
 * (drawn as a simple block-glyph digit) so a render pipeline can verify frame
 * labels independently of timestamps.
 */
export function makeVideoFrame({
  width = 64,
  height = 64,
  number = 0,
  baseColor = { r: 34, g: 139, b: 34, a: 255 },
}: {
  readonly width?: number;
  readonly height?: number;
  readonly number?: number;
  readonly baseColor?: { readonly r: number; readonly g: number; readonly b: number; readonly a: number };
} = {}): Uint8Array {
  const bytes = u8(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      bytes[i] = baseColor.r;
      bytes[i + 1] = baseColor.g;
      bytes[i + 2] = baseColor.b;
      bytes[i + 3] = baseColor.a;
    }
  }
  // Draw the ones digit of `number` as a white 3x5 block glyph centered.
  const digit = number % 10;
  const glyph = digitToGlyph(digit);
  const glyphW = 3;
  const glyphH = 5;
  const ox = Math.floor((width - glyphW) / 2);
  const oy = Math.floor((height - glyphH) / 2);
  for (let gy = 0; gy < glyphH; gy++) {
    for (let gx = 0; gx < glyphW; gx++) {
      if (glyph[gy] & (1 << (glyphW - 1 - gx))) {
        const i = ((oy + gy) * width + (ox + gx)) * 4;
        bytes[i] = 255;
        bytes[i + 1] = 255;
        bytes[i + 2] = 255;
        bytes[i + 3] = 255;
      }
    }
  }
  return bytes;
}

function digitToGlyph(d: number): number[] {
  const patterns: Record<number, number[]> = {
    0: [0b111, 0b101, 0b101, 0b101, 0b111],
    1: [0b010, 0b110, 0b010, 0b010, 0b111],
    2: [0b111, 0b001, 0b111, 0b100, 0b111],
    3: [0b111, 0b001, 0b111, 0b001, 0b111],
    4: [0b101, 0b101, 0b111, 0b001, 0b001],
    5: [0b111, 0b100, 0b111, 0b001, 0b111],
    6: [0b111, 0b100, 0b111, 0b101, 0b111],
    7: [0b111, 0b001, 0b001, 0b001, 0b001],
    8: [0b111, 0b101, 0b111, 0b101, 0b111],
    9: [0b111, 0b101, 0b111, 0b001, 0b111],
  };
  return patterns[d] ?? patterns[0];
}

/**
 * Build an asymmetric still: left half red, right half blue, with a green
 * horizontal stripe across the middle. Orientation pattern is detectable
 * independently of metadata.
 */
export function makeAsymmetricStill({
  width = 128,
  height = 128,
}: { readonly width?: number; readonly height?: number } = {}): Uint8Array {
  const bytes = u8(width * height * 4);
  const midY = Math.floor(height / 2);
  const midX = Math.floor(width / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      if (y === midY || y === midY - 1 || y === midY + 1) {
        r = 0;
        g = 255;
        b = 0;
      } else if (x < midX) {
        r = 255;
        g = 0;
        b = 0;
      } else {
        r = 0;
        g = 0;
        b = 255;
      }
      bytes[i] = r;
      bytes[i + 1] = g;
      bytes[i + 2] = b;
      bytes[i + 3] = 255;
    }
  }
  return bytes;
}

/**
 * Build PCM16 sine-wave WAV bytes deterministically.
 */
export function makePcmSine({
  sampleRateHz = 48000,
  durationSec = 1,
  frequencyHz = 440,
  amplitude = 0.5,
  channels = 1,
}: {
  readonly sampleRateHz?: number;
  readonly durationSec?: number;
  readonly frequencyHz?: number;
  readonly amplitude?: number;
  readonly channels?: number;
} = {}): Uint8Array {
  const sampleCount = Math.round(sampleRateHz * durationSec);
  const byteRate = sampleRateHz * channels * 2;
  const dataSize = sampleCount * channels * 2;
  const fileSize = 36 + dataSize;
  const wav = u8(fileSize);

  writeString(wav, 0, 'RIFF');
  writeU32LE(wav, 4, fileSize - 8);
  writeString(wav, 8, 'WAVE');
  writeString(wav, 12, 'fmt ');
  writeU32LE(wav, 16, 16); // PCM
  writeU16LE(wav, 20, 1); // format PCM
  writeU16LE(wav, 22, channels);
  writeU32LE(wav, 24, sampleRateHz);
  writeU32LE(wav, 28, byteRate);
  writeU16LE(wav, 32, channels * 2); // block align
  writeU16LE(wav, 34, 16); // bits per sample
  writeString(wav, 36, 'data');
  writeU32LE(wav, 40, dataSize);

  const twoPi = 2 * Math.PI;
  let offset = 44;
  for (let n = 0; n < sampleCount; n++) {
    const phase = (twoPi * frequencyHz * n) / sampleRateHz;
    const sample = Math.floor(Math.sin(phase) * amplitude * 0x7fff);
    for (let c = 0; c < channels; c++) {
      writeU16LE(wav, offset, sample);
      offset += 2;
    }
  }
  return wav;
}

/**
 * Build a click-track WAV: a short click tone at regular BPM intervals.
 */
export function makeClickTrack({
  sampleRateHz = 48000,
  durationSec = 4,
  bpm = 120,
  clickFreqHz = 880,
  clickMs = 50,
}: {
  readonly sampleRateHz?: number;
  readonly durationSec?: number;
  readonly bpm?: number;
  readonly clickFreqHz?: number;
  readonly clickMs?: number;
} = {}): Uint8Array {
  const sampleCount = Math.round(sampleRateHz * durationSec);
  const byteRate = sampleRateHz * 2;
  const dataSize = sampleCount * 2;
  const fileSize = 36 + dataSize;
  const wav = u8(fileSize);

  writeString(wav, 0, 'RIFF');
  writeU32LE(wav, 4, fileSize - 8);
  writeString(wav, 8, 'WAVE');
  writeString(wav, 12, 'fmt ');
  writeU32LE(wav, 16, 16);
  writeU16LE(wav, 20, 1);
  writeU16LE(wav, 22, 1);
  writeU32LE(wav, 24, sampleRateHz);
  writeU32LE(wav, 28, byteRate);
  writeU16LE(wav, 32, 2);
  writeU16LE(wav, 34, 16);
  writeString(wav, 36, 'data');
  writeU32LE(wav, 40, dataSize);

  const spb = (60 / bpm) * sampleRateHz; // samples per beat
  const clickSamples = Math.round((clickMs / 1000) * sampleRateHz);
  const twoPi = 2 * Math.PI;
  let offset = 44;
  for (let n = 0; n < sampleCount; n++) {
    let sample = 0;
    const beat = Math.floor(n / spb);
    const beatOffset = n - beat * spb;
    if (beatOffset < clickSamples) {
      const phase = (twoPi * clickFreqHz * beatOffset) / sampleRateHz;
      const envelope = 1 - beatOffset / clickSamples;
      sample = Math.floor(Math.sin(phase) * envelope * 0x7fff * 0.5);
    }
    writeU16LE(wav, offset, sample);
    offset += 2;
  }
  return wav;
}

/**
 * Build timestamped SRT bytes from (startMs, endMs, text) cues.
 */
export function makeSrt({
  cues,
}: {
  readonly cues: readonly {
    readonly startMs: number;
    readonly endMs: number;
    readonly text: string;
  }[];
}): Uint8Array {
  const lines: string[] = [];
  let index = 1;
  for (const cue of cues) {
    lines.push(String(index++));
    lines.push(`${formatSrtTime(cue.startMs)} --> ${formatSrtTime(cue.endMs)}`);
    lines.push(cue.text);
    lines.push('');
  }
  const encoder = new TextEncoder();
  return encoder.encode(lines.join('\n'));
}

function formatSrtTime(ms: number): string {
  const total = Math.max(0, Math.round(ms));
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor((total % 3_600_000) / 60_000);
  const s = Math.floor((total % 60_000) / 1_000);
  const msPart = total % 1_000;
  return (
    String(h).padStart(2, '0') +
    ':' +
    String(m).padStart(2, '0') +
    ':' +
    String(s).padStart(2, '0') +
    ',' +
    String(msPart).padStart(3, '0')
  );
}

/**
 * Build deterministic corrupt bytes of a given length.
 */
export function makeCorruptBytes({
  length = 64,
  seed = 0,
}: { readonly length?: number; readonly seed?: number } = {}): Uint8Array {
  const bytes = u8(length);
  let state = seed >>> 0;
  for (let i = 0; i < length; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    bytes[i] = state & 0xff;
  }
  return bytes;
}

/**
 * Build a FixtureManifest from deterministic inputs.
 *
 * `actual` fields record observed keyframe/time intervals, orientation and
 * codec separately from `intended` labels so tests can compare independently.
 */
export function makeFixture(
  kind: FixtureKind,
  options: {
    readonly fileName: string;
    readonly mimeType: string;
    readonly bytes: Uint8Array;
    readonly intended?: FixtureManifest['intended'];
    readonly actual?: FixtureManifest['actual'];
  }
): FixtureManifest {
  return {
    kind,
    fileName: options.fileName,
    mimeType: options.mimeType,
    bytes: options.bytes.slice(),
    intended: options.intended ?? {},
    actual: options.actual ?? {},
  };
}

export type EncodableVideoCodec = VideoCodec;
export type EncodableAudioCodec = AudioCodec;
