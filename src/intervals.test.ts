import { describe, expect, it } from 'vitest';
import { us, rate, type Us } from './time';
import {
  splitClip,
  trimClip,
  subtractRange,
  rippleSequence,
  resolveLinks,
  clipTimelineSpan,
  spansOverlap,
  type IntervalOutcome,
  type IntervalOk,
  type IntervalFail,
} from './intervals';
import { type Clip, type Sequence } from './model';

const baseProperties: Clip['properties'] = {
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
};

function makeClip(
  id: string,
  assetId: string,
  timelineStartUs: Us,
  sourceInUs: Us,
  sourceOutUs: Us,
  rateNum = 1,
  rateDen = 1,
  linkGroupId: string | null = null
): Clip {
  return {
    id,
    assetId,
    streamId: 's1',
    timelineStartUs,
    sourceInUs,
    sourceOutUs,
    rate: rate(rateNum, rateDen),
    linkGroupId,
    properties: { ...baseProperties },
  };
}

function makeSequence(clips: Clip[]): Sequence {
  return {
    id: 'seq1',
    name: 'Sequence 1',
    canvas: { widthPx: 1920, heightPx: 1080 },
    frameRate: rate(30, 1),
    sampleRateHz: 48000,
    tracks: [
      {
        id: 'track1',
        name: 'Video 1',
        kind: 'video',
        role: 'main',
        visible: true,
        locked: false,
        mix: { mute: false, solo: false, gain: 1, fadeInUs: null, fadeOutUs: null },
      },
    ],
    clips,
    transitions: [],
    linkGroups: [],
  };
}

function okOf<T>(outcome: IntervalOutcome<T>): IntervalOk<T> {
  expect(outcome.ok).toBe(true);
  return outcome as IntervalOk<T>;
}

function failOf<T>(outcome: IntervalOutcome<T>): IntervalFail {
  expect(outcome.ok).toBe(false);
  return outcome as IntervalFail;
}

// ---------------------------------------------------------------------------
// splitClip
// ---------------------------------------------------------------------------

describe('splitClip', () => {
  it('splits a clip preserving source phase at 1.25x speed', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(20000000), 5, 4); // 1.25x, 20s source
    const seq = makeSequence([clip]);
    const result = okOf(splitClip(seq, 'c1', us(4000000), 'left', 'right')); // timeline 4s
    // timeline 4s at 1.25x => source offset 5s => source split at 5s
    expect(result.value.left.sourceOutUs).toBe(us(5000000));
    expect(result.value.right.sourceInUs).toBe(us(5000000));
    expect(result.value.left.timelineStartUs).toBe(us(0));
    expect(result.value.right.timelineStartUs).toBe(us(4000000));
    expect(result.value.left.id).toBe('left');
    expect(result.value.right.id).toBe('right');
  });

  it('rejects split at timeline start (zero left piece)', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const seq = makeSequence([clip]);
    const result = failOf(splitClip(seq, 'c1', us(0), 'left', 'right'));
    expect(result.error.kind).toBe('validation');
  });

  it('rejects split at timeline end (zero right piece)', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const seq = makeSequence([clip]);
    const result = failOf(splitClip(seq, 'c1', us(10000000), 'left', 'right'));
    expect(result.error.kind).toBe('validation');
  });

  it('rejects split outside clip span', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const seq = makeSequence([clip]);
    const result = failOf(splitClip(seq, 'c1', us(15000000), 'left', 'right'));
    expect(result.error.kind).toBe('validation');
  });

  it('rejects missing clip', () => {
    const seq = makeSequence([]);
    const result = failOf(splitClip(seq, 'nope', us(0), 'left', 'right'));
    expect(result.error.kind).toBe('notFound');
  });

  it('does not mutate the input clip', () => {
    const original = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const seq = makeSequence([original]);
    splitClip(seq, 'c1', us(4000000), 'left', 'right');
    expect(seq.clips[0]).toBe(original);
    expect(original.sourceOutUs).toBe(us(10000000));
  });
});

// ---------------------------------------------------------------------------
// trimClip
// ---------------------------------------------------------------------------

describe('trimClip', () => {
  it('trims a clip source span preserving timeline start', () => {
    const clip = makeClip('c1', 'a1', us(10000000), us(0), us(10000000));
    const seq = makeSequence([clip]);
    const result = okOf(trimClip(seq, 'c1', us(2000000), us(8000000)));
    expect(result.value.clip.timelineStartUs).toBe(us(10000000));
    expect(result.value.clip.sourceInUs).toBe(us(2000000));
    expect(result.value.clip.sourceOutUs).toBe(us(8000000));
  });

  it('rejects out-of-range trim extension', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const seq = makeSequence([clip]);
    const result = failOf(trimClip(seq, 'c1', us(0), us(15000000)));
    expect(result.error.kind).toBe('validation');
  });

  it('rejects zero-length trim', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const seq = makeSequence([clip]);
    const result = failOf(trimClip(seq, 'c1', us(5000000), us(5000000)));
    expect(result.error.kind).toBe('validation');
  });

  it('does not mutate the input clip', () => {
    const original = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const seq = makeSequence([original]);
    trimClip(seq, 'c1', us(2000000), us(8000000));
    expect(seq.clips[0]).toBe(original);
  });
});

// ---------------------------------------------------------------------------
// subtractRange
// ---------------------------------------------------------------------------

describe('subtractRange', () => {
  it('removes a fully contained clip', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const clips = [clip];
    const result = subtractRange(clips, us(0), us(10000000));
    expect(result.retained).toEqual([]);
    expect(result.removed).toEqual(['c1']);
  });

  it('retains left fragment for a prefix-covering range', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const clips = [clip];
    const result = subtractRange(clips, us(4000000), us(10000000));
    expect(result.retained.length).toBe(1);
    const left = result.retained[0];
    expect(left).toBeDefined();
    if (left) {
      expect(left.timelineStartUs).toBe(us(0));
      expect(left.sourceOutUs).toBe(us(4000000));
    }
    expect(result.removed).toEqual([]);
  });

  it('retains right fragment for a suffix-covering range', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const clips = [clip];
    const result = subtractRange(clips, us(0), us(6000000));
    expect(result.retained.length).toBe(1);
    const right = result.retained[0];
    expect(right).toBeDefined();
    if (right) {
      expect(right.timelineStartUs).toBe(us(6000000));
      expect(right.sourceInUs).toBe(us(6000000));
    }
    expect(result.removed).toEqual([]);
  });

  it('retains both fragments for an inner gap', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const clips = [clip];
    const result = subtractRange(clips, us(3000000), us(7000000));
    expect(result.retained.length).toBe(2);
    const [left, right] = result.retained;
    expect(left).toBeDefined();
    expect(right).toBeDefined();
    if (left) {
      expect(left.timelineStartUs).toBe(us(0));
    }
    if (right) {
      expect(right.timelineStartUs).toBe(us(7000000));
    }
    expect(result.removed).toEqual([]);
  });

  it('retains both fragments for inner gap', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const clips = [clip];
    const result = subtractRange(clips, us(3000000), us(7000000));
    expect(result.retained.length).toBe(2);
    const [left, right] = result.retained;
    expect(left).toBeDefined();
    expect(right).toBeDefined();
    if (left) {
      expect(left.timelineStartUs).toBe(us(0));
    }
    if (right) {
      expect(right.timelineStartUs).toBe(us(7000000));
    }
    expect(result.removed).toEqual([]);
  });

  it('keeps outside clips untouched', () => {
    const left = makeClip('c1', 'a1', us(0), us(0), us(4000000));
    const right = makeClip('c2', 'a2', us(10000000), us(0), us(4000000));
    const clips = [left, right];
    const result = subtractRange(clips, us(5000000), us(9000000));
    expect(result.retained.length).toBe(2);
    expect(result.retained[0]).toBe(left);
    expect(result.retained[1]).toBe(right);
    expect(result.removed).toEqual([]);
  });

  it('handles touching ranges (no removal)', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const clips = [clip];
    const result = subtractRange(clips, us(5000000), us(10000000));
    expect(result.retained.length).toBe(1);
    const first = result.retained[0];
    expect(first).toBeDefined();
    if (first) {
      expect(first.sourceOutUs).toBe(us(5000000));
    }
    expect(result.removed).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// rippleSequence
// ---------------------------------------------------------------------------

describe('rippleSequence', () => {
  it('[190s,195s) on 240s yields 235s, right fragment at source 195s on timeline 190s', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(240000000));
    const seq = makeSequence([clip]);
    const result = okOf(rippleSequence(seq, us(190000000), us(195000000)));
    expect(result.value.sequence.clips.length).toBe(2);
    const [left, right] = result.value.sequence.clips;
    expect(left).toBeDefined();
    expect(right).toBeDefined();
    if (right) {
      expect(right.timelineStartUs).toBe(us(190000000));
      expect(right.sourceInUs).toBe(us(195000000));
      expect(right.sourceOutUs).toBe(us(240000000));
    }
    if (left) {
      expect(left.timelineStartUs).toBe(us(0));
      expect(left.sourceOutUs).toBe(us(190000000));
    }
    expect(result.value.affectedIds).toEqual(['c1']);
  });

  it('shifts later content earlier by b-a across a gap', () => {
    const left = makeClip('c1', 'a1', us(0), us(0), us(4000000)); // [0,4)
    const right = makeClip('c2', 'a2', us(10000000), us(0), us(6000000)); // [10,16)
    const seq = makeSequence([left, right]);
    const result = okOf(rippleSequence(seq, us(1000000), us(2000000)));
    expect(result.value.sequence.clips.length).toBe(3);
    const sorted = result.value.sequence.clips.slice().sort(
      (x, y) => x.timelineStartUs - y.timelineStartUs
    );
    // c1 is split at 1s: left [0,1) at timeline 0, right [2,4) shifted to timeline 1
    // c2 shifted left by 1s to timeline 9s
    expect(sorted.length).toBe(3);
    const atZero = sorted[0];
    const atOne = sorted[1];
    const atNine = sorted[2];
    expect(atZero).toBeDefined();
    expect(atOne).toBeDefined();
    expect(atNine).toBeDefined();
    if (atZero) {
      expect(atZero.timelineStartUs).toBe(us(0));
    }
    if (atOne) {
      expect(atOne.timelineStartUs).toBe(us(1000000));
    }
    if (atNine) {
      expect(atNine.timelineStartUs).toBe(us(9000000));
    }
  });

  it('produces deterministic affected ids and deleted edges', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(20000000));
    const seq = makeSequence([clip]);
    const result = okOf(rippleSequence(seq, us(5000000), us(10000000)));
    expect(result.value.affectedIds).toEqual(['c1']);
    expect(result.value.deletedEdges.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// resolveLinks
// ---------------------------------------------------------------------------

describe('resolveLinks', () => {
  it('resolves link group members', () => {
    const c1 = makeClip('c1', 'a1', us(0), us(0), us(10000000), 1, 1, 'g1');
    const c2 = makeClip('c2', 'a2', us(10000000), us(0), us(10000000), 1, 1, 'g1');
    const seq = makeSequence([c1, c2]);
    seq.linkGroups = [{ id: 'g1', memberIds: ['c1', 'c2'] }];
    const result = okOf(resolveLinks(seq, 'c1'));
    expect(result.value.groupId).toBe('g1');
    expect(result.value.members).toEqual(['c1', 'c2']);
  });

  it('rejects clip not in link group', () => {
    const clip = makeClip('c1', 'a1', us(0), us(0), us(10000000));
    const seq = makeSequence([clip]);
    const result = failOf(resolveLinks(seq, 'c1'));
    expect(result.error.kind).toBe('validation');
  });

  it('rejects missing clip', () => {
    const seq = makeSequence([]);
    const result = failOf(resolveLinks(seq, 'nope'));
    expect(result.error.kind).toBe('notFound');
  });
});

// ---------------------------------------------------------------------------
// Span helpers
// ---------------------------------------------------------------------------

describe('span helpers', () => {
  it('clipTimelineSpan returns start and end', () => {
    const clip = makeClip('c1', 'a1', us(5000000), us(0), us(10000000));
    const span = clipTimelineSpan(clip);
    expect(span.startUs).toBe(us(5000000));
    expect(span.endUs).toBe(us(15000000));
  });

  it('spansOverlap detects overlap and non-overlap', () => {
    const a = { startUs: us(0), endUs: us(5000000) };
    const b = { startUs: us(4000000), endUs: us(9000000) };
    const c = { startUs: us(5000000), endUs: us(10000000) };
    expect(spansOverlap(a, b)).toBe(true);
    expect(spansOverlap(a, c)).toBe(false); // half-open touch is no overlap
  });
});
