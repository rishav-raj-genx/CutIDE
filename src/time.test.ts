import { describe, expect, it } from 'vitest';
import {
  us,
  rate,
  parseTime,
  formatTime,
  frameUs,
  sourceAt,
} from './time';
import { validateProject, emptyProject, type Project, type Track } from './model';

// ---------------------------------------------------------------------------
// Us
// ---------------------------------------------------------------------------

describe('Us', () => {
  it('accepts zero and positive safe integers', () => {
    expect(us(0)).toBe(0);
    expect(us(190000000)).toBe(190000000);
    expect(us(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it.each([-1, -1000, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects %s',
    (bad) => {
      expect(() => us(bad)).toThrow();
    }
  );
});

// ---------------------------------------------------------------------------
// Rate
// ---------------------------------------------------------------------------

describe('rate', () => {
  it('normalizes by gcd', () => {
    expect(rate(2, 4)).toEqual({ numerator: 1, denominator: 2 });
    expect(rate(30000, 1001)).toEqual({ numerator: 30000, denominator: 1001 });
  });

  it.each([0, -1, 1.5, NaN, Infinity])('rejects numerator %s', (bad) => {
    expect(() => rate(bad, 1)).toThrow();
  });

  it.each([0, -1, 1.5])('rejects denominator %s', (bad) => {
    expect(() => rate(1, bad)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// parseTime / formatTime
// ---------------------------------------------------------------------------

describe('parseTime', () => {
  it('parses 3:10 as 190000000 Us', () => {
    expect(parseTime('3:10')).toBe(190000000);
  });

  it('parses 1:20 as 80000000 Us', () => {
    expect(parseTime('1:20')).toBe(80000000);
  });

  it('round trips 125:02.007', () => {
    const parsed = parseTime('125:02.007');
    expect(parsed).toBe(125 * 60 * 1000000 + 2 * 1000000 + 7000);
    expect(formatTime(parsed)).toBe('125:02.007');
  });

  it('formats 3:10 as 03:10.000', () => {
    expect(formatTime(us(190000000))).toBe('03:10.000');
  });

  it('formats 1:20 as 01:20.000', () => {
    expect(formatTime(us(80000000))).toBe('01:20.000');
  });

  it('formats sub-second values with three fractional digits', () => {
    expect(formatTime(us(500))).toBe('00:00.001');
    expect(formatTime(us(1234567))).toBe('00:01.235');
  });

  it('rejects bad seconds (>= 60)', () => {
    for (const bad of ['1:60', '0:99', '3:10.5:00']) {
      expect(() => parseTime(bad)).toThrow(/invalid timestamp|seconds/);
    }
  });

  it('rejects malformed timestamps', () => {
    for (const bad of ['', '3', '3:1', '3:10.1234', '1:2:3:4', 'abc', '1:02:xyz']) {
      expect(() => parseTime(bad)).toThrow(/invalid timestamp/);
    }
  });

  it('accepts h:mm:ss.fraction', () => {
    expect(parseTime('1:00:00.500')).toBe(3600500000);
    expect(formatTime(parseTime('1:00:00.500'))).toBe('60:00.500');
  });

  it('unbounded minutes in m:ss form', () => {
    expect(parseTime('125:00')).toBe(125 * 60 * 1000000);
    expect(formatTime(parseTime('125:00'))).toBe('125:00.000');
  });
});

// ---------------------------------------------------------------------------
// frameUs
// ---------------------------------------------------------------------------

describe('frameUs', () => {
  it('frame 0 is 0 at any rate', () => {
    expect(frameUs(rate(30, 1), 0)).toBe(0);
    expect(frameUs(rate(30000, 1001), 0)).toBe(0);
  });

  it('computes frame 1 at 30000/1001 over an hour using wide intermediates', () => {
    const r = rate(30000, 1001);
    // round(1 * 1,000,000 * 1001 / 30000) = round(33366.66...) = 33367
    expect(frameUs(r, 1)).toBe(33367);
    // Monotonic across an hour's worth of frames (~107892 frames)
    const oneHourUs = 3600 * 1000000;
    const framesInHour = Math.floor(oneHourUs / 33367);
    let previous = frameUs(r, 0);
    for (let n = 1; n <= framesInHour; n++) {
      const current = frameUs(r, n);
      expect(current).toBeGreaterThanOrEqual(previous);
      previous = current;
    }
    expect(frameUs(r, framesInHour)).toBeLessThanOrEqual(oneHourUs);
  });

  it('never accumulates rounded frame lengths (closed form)', () => {
    const r = rate(3, 2); // 1.5x
    const f1 = frameUs(r, 1); // round(1e6 * 2 / 3) = 666667
    const f2 = frameUs(r, 2); // round(2e6 * 2 / 3) = 1333333
    expect(f1).toBe(666667);
    expect(f2).toBe(1333333);
    // f2 must not equal 2 * f1 (that would be accumulated rounding)
    expect(f2).not.toBe(2 * f1);
  });

  it('rejects negative frame numbers', () => {
    expect(() => frameUs(rate(30, 1), -1)).toThrow();
    expect(() => frameUs(rate(30, 1), 1.5)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// sourceAt
// ---------------------------------------------------------------------------

describe('sourceAt', () => {
  it('maps timeline to source at 1.25x speed', () => {
    const r = rate(5, 4); // 1.25x
    const anchor = us(10000000); // 10s
    // timeline 4s at 1.25x => source offset 5s => 15s
    expect(sourceAt(r, us(4000000), anchor)).toBe(15000000);
  });

  it('maps timeline to source at unity with no offset', () => {
    const r = rate(1, 1);
    expect(sourceAt(r, us(7000000), us(0))).toBe(7000000);
  });

  it('retains anchor for zero-length timeline', () => {
    expect(sourceAt(rate(5, 4), us(0), us(1234567))).toBe(1234567);
  });
});

// ---------------------------------------------------------------------------
// Model validation
// ---------------------------------------------------------------------------

function makeAsset(
  id: string,
  durationUs = 10000000
): Project['assets'][string] {
  return {
    id,
    name: id,
    kind: 'video',
    durationUs,
    sampleRateHz: null,
    vaultRef: `vault://${id}`,
    generation: 0,
    widthPx: null,
    heightPx: null,
  };
}

function makeClip(
  id: string,
  assetId: string,
  timelineStartUs: number,
  sourceInUs = 0,
  sourceOutUs = 5000000
): Project['sequences'][0]['clips'][number] {
  return {
    id,
    assetId,
    streamId: 's1',
    timelineStartUs,
    sourceInUs,
    sourceOutUs,
    rate: { numerator: 1, denominator: 1 },
    linkGroupId: null,
    properties: {
      mix: { mute: false, solo: false, gain: 1, fadeInUs: null, fadeOutUs: null },
      visual: {
        crop: { top: 0, right: 0, bottom: 0, left: 0 },
        anchor: { x: 0.5, y: 0.5 },
        scale: 1,
        translation: { x: 0, y: 0 },
        rotation: 0,
        fit: 'contain',
        opacity: 1,
        blend: 'normal',
        rgb: { r: 1, g: 1, b: 1 },
        exposure: 0,
        temperature: 0,
        tint: 0,
        brightness: 1,
        contrast: 1,
        saturation: 1,
        sharpness: 0,
        clarity: 0,
        vignette: 0,
        frozen: false,
      },
      motion: { channels: [], localTime: false, presetVersion: 0, phaseSeed: 'default' },
    },
  };
}

function defaultSequence(): Project['sequences'][number] {
  return {
    id: 'seq-1',
    name: 'Sequence 1',
    canvas: { widthPx: 1920, heightPx: 1080 },
    frameRate: { numerator: 30, denominator: 1 },
    sampleRateHz: 48000,
    tracks: [
      {
        id: 'track-1',
        name: 'Video 1',
        kind: 'video',
        role: 'main',
        visible: true,
        locked: false,
        mix: {
          mute: false,
          solo: false,
          gain: 1,
          fadeInUs: null,
          fadeOutUs: null,
        },
      },
    ],
    clips: [],
    transitions: [],
    linkGroups: [],
  };
}

function buildProject(
  mutate: (project: Project) => void = () => {}
): Project {
  const project: Project = emptyProject('proj-1', 'Test Project');
  project.assets = {
    vid1: makeAsset('vid1', 60000000),
    aud1: makeAsset('aud1', 60000000),
  };
  project.sequences = [defaultSequence()];
  mutate(project);
  return project;
}

function firstSequence(project: Project): Project['sequences'][number] {
  const seq = project.sequences[0];
  if (!seq) {
    throw new Error('CutIDE: expected at least one sequence');
  }
  return seq;
}

function firstTrack(sequence: Project['sequences'][number]): Track {
  const track = sequence.tracks[0];
  if (!track) {
    throw new Error('CutIDE: expected at least one track');
  }
  return track;
}

describe('validateProject', () => {
  it('accepts a clean empty project', () => {
    const project = emptyProject('proj-empty', 'Empty');
    expect(() => validateProject(project)).not.toThrow();
    expect(validateProject(project).version).toBe(1);
    expect(validateProject(project).sequences).toEqual([]);
  });

  it('rejects malformed unknown keys (strict schema)', () => {
    const project = buildProject();
    (project as Record<string, unknown>).bogusKey = 'nope';
    expect(() => validateProject(project)).toThrow();
  });

  it('rejects dangling clip asset references', () => {
    const project = buildProject((p) => {
      const seq = firstSequence(p);
      p.sequences = [{ ...seq, clips: [makeClip('clip-1', 'missing-asset', 0)] }];
    });
    expect(() => validateProject(project)).toThrow(/dangling|asset/);
  });

  it('rejects duplicate clip ids', () => {
    const clip = makeClip('clip-1', 'vid1', 0);
    const project = buildProject((p) => {
      const seq = firstSequence(p);
      p.sequences = [{ ...seq, clips: [clip, { ...clip, id: 'clip-1' }] }];
    });
    expect(() => validateProject(project)).toThrow(/duplicate/);
  });

  it('rejects duplicate track ids', () => {
    const project = buildProject((p) => {
      const seq = firstSequence(p);
      const track = firstTrack(seq);
      p.sequences = [{ ...seq, tracks: [track, { ...track, id: 'track-1' }] }];
    });
    expect(() => validateProject(project)).toThrow(/duplicate/);
  });

  it('rejects overlapping clips on the same lane', () => {
    const project = buildProject((p) => {
      const seq = firstSequence(p);
      p.sequences = [
        {
          ...seq,
          clips: [
            makeClip('clip-1', 'vid1', 0, 0, 5000000),
            makeClip('clip-2', 'vid1', 2500000, 0, 5000000),
          ],
        },
      ];
    });
    expect(() => validateProject(project)).toThrow(/overlap/);
  });

  it('accepts non-overlapping adjacent clips (half-open end)', () => {
    const project = buildProject((p) => {
      const seq = firstSequence(p);
      p.sequences = [
        {
          ...seq,
          clips: [
            makeClip('clip-1', 'vid1', 0, 0, 5000000),
            makeClip('clip-2', 'vid1', 5000000, 0, 5000000),
          ],
        },
      ];
    });
    expect(() => validateProject(project)).not.toThrow();
  });
});
