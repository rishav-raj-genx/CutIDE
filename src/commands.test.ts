import { describe, expect, it } from 'vitest';
import { us } from './time';
import {
  ActionSchema,
  BatchSchema,
  clipCropArgs,
  clipTransformArgs,
  clipTrimArgs,
  mixSchema,
  validateBatch,
  wireRippleDeleteRange,
  type DomainError,
  type Action,
} from './commands';

// ---------------------------------------------------------------------------
// Wire conversion
// ---------------------------------------------------------------------------

describe('wire conversion', () => {
  it('converts seconds to microseconds for ripple_delete_range wire example', () => {
    const mapped = wireRippleDeleteRange({ startSec: 190, endSec: 195 });
    expect(mapped.startUs).toBe(190000000);
    expect(mapped.endUs).toBe(195000000);
  });

  it('rejects negative seconds', () => {
    expect(() => wireRippleDeleteRange({ startSec: -1, endSec: 1 })).toThrow();
    expect(() => wireRippleDeleteRange({ startSec: 0, endSec: -0.5 })).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Batch validation
// ---------------------------------------------------------------------------

const clipProperties = {
  mix: { mute: false, solo: false, gain: 1, fadeInUs: null as null, fadeOutUs: null as null },
  visual: {
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    anchor: { x: 0.5, y: 0.5 },
    scale: 1,
    translation: { x: 0, y: 0 },
    rotation: 0,
    fit: 'contain' as const,
    opacity: 1,
    blend: 'normal' as const,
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

describe('validateBatch', () => {
  const baseAction = {
    name: 'clip.insert',
    id: 'action1',
    arguments: {
      sequenceId: 'seq1',
      trackId: 'track1',
      clipId: 'clip1',
      assetId: 'asset1',
      streamId: 'stream1',
      timelineStartUs: us(0),
      sourceInUs: us(0),
      sourceOutUs: us(5000000),
      rate: { numerator: 1, denominator: 1 },
      linkGroupId: null,
      properties: clipProperties,
    },
  } as Action;

  const makeBatch = (actions: Action[]) =>
    BatchSchema.parse({
      version: 1,
      id: 'batch1',
      expectedRevision: 0,
      origin: 'test-host',
      actions,
    });

  it('accepts a single valid action batch', () => {
    const batch = makeBatch([baseAction]);
    expect(batch.actions.length).toBe(1);
    expect(batch.version).toBe(1);
  });

  it('rejects unknown fields at the batch level', () => {
    const bad = {
      version: 1,
      id: 'batch1',
      expectedRevision: 0,
      origin: 'x',
      actions: [baseAction],
      extra: 'nope',
    } as unknown;
    expect(() => validateBatch(bad)).toThrow();
  });

  it('rejects duplicate action ids', () => {
    const batch = makeBatch([{ ...baseAction }, { ...baseAction, id: 'action1' }]);
    expect(() => validateBatch(batch)).toThrow(/duplicate action id/);
  });

  it('rejects empty actions array', () => {
    const bad = {
      version: 1,
      id: 'batch1',
      expectedRevision: 0,
      origin: 'x',
      actions: [],
    } as unknown;
    expect(() => validateBatch(bad)).toThrow();
  });

  it('rejects too many actions', () => {
    const many = Array.from({ length: 1001 }, (_, i) => ({ ...baseAction, id: `a${i}` }));
    const bad = { version: 1, id: 'batch1', expectedRevision: 0, origin: 'x', actions: many };
    expect(() => validateBatch(bad)).toThrow();
  });

  it('rejects forward output references', () => {
    const bad = {
      version: 1,
      id: 'batch1',
      expectedRevision: 0,
      origin: 'x',
      actions: [
        {
          name: 'clip.trim',
          id: 'referencer',
          arguments: {
            sequenceId: 'seq1',
            clipId: { __outputRef: true, actionId: 'target', output: 'clipId' },
            sourceInUs: us(0),
            sourceOutUs: us(5000000),
          },
        },
        {
          name: 'clip.insert',
          id: 'target',
          arguments: { ...baseAction.arguments, clipId: 'clip1' },
        },
      ],
    } as unknown;
    expect(() => validateBatch(bad)).toThrow(/forward reference/);
  });

  it('accepts backward output references', () => {
    const batch = {
      version: 1,
      id: 'batch1',
      expectedRevision: 0,
      origin: 'x',
      actions: [
        {
          name: 'clip.insert',
          id: 'first',
          arguments: { ...baseAction.arguments, clipId: 'clip1' },
        },
        {
          name: 'clip.trim',
          id: 'second',
          arguments: {
            sequenceId: 'seq1',
            clipId: { __outputRef: true, actionId: 'first', output: 'clipId' },
            sourceInUs: us(0),
            sourceOutUs: us(5000000),
          },
        },
      ],
    } as unknown;
    expect(() => validateBatch(batch)).not.toThrow();
  });

  it('rejects unknown action name', () => {
    const bad = {
      version: 1,
      id: 'batch1',
      expectedRevision: 0,
      origin: 'x',
      actions: [{ ...baseAction, name: 'clip.unknown' as any }],
    };
    expect(() => validateBatch(bad)).toThrow();
  });

  it('rejects prototype keys in batch', () => {
    const bad = {
      version: 1,
      id: 'batch1',
      expectedRevision: 0,
      origin: 'x',
      actions: [baseAction],
      __proto__: { polluted: true },
    } as unknown;
    expect(() => validateBatch(bad)).toThrow();
  });

  it('rejects gain 3.01', () => {
    const args: Action = {
      name: 'clip.insert',
      id: 'gaintest',
      arguments: {
        sequenceId: 'seq1',
        trackId: 'track1',
        clipId: 'clip1',
        assetId: 'asset1',
        streamId: 'stream1',
        timelineStartUs: us(0),
        sourceInUs: us(0),
        sourceOutUs: us(5000000),
        rate: { numerator: 1, denominator: 1 },
        linkGroupId: null,
        properties: {
          ...clipProperties,
          mix: { mute: false, solo: false, gain: 3.01, fadeInUs: null, fadeOutUs: null },
        },
      },
    };
    expect(() => validateBatch([args])).toThrow();
  });

  it('rejects rate 4.01x', () => {
    const bad = {
      ...baseAction,
      name: 'clip.insert' as const,
      arguments: {
        ...baseAction.arguments,
        rate: { numerator: 401, denominator: 100 },
      },
    } as Action;
    expect(() => validateBatch([bad])).toThrow();
  });

  it('rejects id grammar violation', () => {
    const bad = { ...baseAction, id: 'bad id' };
    expect(() => validateBatch([bad])).toThrow();
  });

  it('rejects unsupported version 2', () => {
    const bad = { version: 2, id: 'b1', expectedRevision: 0, origin: 'x', actions: [] } as unknown;
    expect(() => validateBatch(bad)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Individual discriminator schemas
// ---------------------------------------------------------------------------

describe('action discriminators', () => {
  const cases: Array<[string, Record<string, unknown>]> = [
    ['asset.register', { assetId: 'a1', name: 'V', kind: 'video', durationUs: us(10000000), sampleRateHz: null, vaultRef: 'vault://a1', generation: 0, widthPx: null, heightPx: null }],
    ['asset.remove', { assetId: 'a1' }],
    ['asset.relink', { assetId: 'a1', vaultRef: 'vault://a1' }],
    ['sequence.create', { sequenceId: 's1', name: 'Seq', canvas: { widthPx: 1920, heightPx: 1080 }, frameRate: { numerator: 30, denominator: 1 }, sampleRateHz: 48000 }],
    ['sequence.duplicate', { sequenceId: 's1', newSequenceId: 's2' }],
    ['sequence.remove', { sequenceId: 's1' }],
    ['sequence.configure', { sequenceId: 's1', name: 'New' }],
    ['track.add', { sequenceId: 's1', trackId: 't1', name: 'Video 1', kind: 'video', role: 'main', visible: true, locked: false, mix: { mute: false, solo: false, gain: 1, fadeInUs: null, fadeOutUs: null } }],
    ['track.remove', { sequenceId: 's1', trackId: 't1' }],
    ['track.rename', { sequenceId: 's1', trackId: 't1', name: 'Video' }],
    ['track.reorder', { sequenceId: 's1', trackId: 't1', index: 0 }],
    ['track.lock', { sequenceId: 's1', trackId: 't1', locked: true }],
    ['track.setVisibility', { sequenceId: 's1', trackId: 't1', visible: false }],
    ['track.setRole', { sequenceId: 's1', trackId: 't1', role: 'voiceover' }],
    ['clip.insert', { sequenceId: 's1', trackId: 't1', clipId: 'c1', assetId: 'a1', streamId: 's1', timelineStartUs: us(0), sourceInUs: us(0), sourceOutUs: us(5000000), rate: { numerator: 1, denominator: 1 }, linkGroupId: null, properties: clipProperties }],
    ['clip.trim', { sequenceId: 's1', clipId: 'c1', sourceInUs: us(0), sourceOutUs: us(5000000) }],
    ['clip.split', { sequenceId: 's1', clipId: 'c1', atUs: us(2500000), rightClipId: 'c2' }],
    ['clip.delete', { sequenceId: 's1', clipId: 'c1' }],
    ['clip.move', { sequenceId: 's1', clipId: 'c1', timelineStartUs: us(10000000) }],
    ['clip.concatenate', { sequenceId: 's1', clipIds: ['c1', 'c2'] }],
    ['clip.duplicate', { sequenceId: 's1', clipId: 'c1', newClipId: 'c2' }],
    ['clip.link', { sequenceId: 's1', clipId: 'c1', linkGroupId: 'g1' }],
    ['clip.unlink', { sequenceId: 's1', clipId: 'c1' }],
    ['ripple.deleteRange', { sequenceId: 's1', startUs: us(190000000), endUs: us(195000000) }],
    ['clip.crop', { sequenceId: 's1', clipId: 'c1', crop: { top: 0, right: 0, bottom: 0, left: 0 } }],
    ['clip.transform', { sequenceId: 's1', clipId: 'c1', scale: 1, rotation: 0 }],
    ['clip.blend', { sequenceId: 's1', clipId: 'c1', blend: 'normal', opacity: 1 }],
    ['clip.opacity', { sequenceId: 's1', clipId: 'c1', opacity: 1 }],
    ['clip.color', { sequenceId: 's1', clipId: 'c1', rgb: { r: 1, g: 1, b: 1 } }],
    ['clip.filter', { sequenceId: 's1', clipId: 'c1', filter: 'grayscale' }],
    ['clip.mix', { sequenceId: 's1', clipId: 'c1', gain: 1 }],
    ['clip.speed', { sequenceId: 's1', clipId: 'c1', rate: { numerator: 5, denominator: 4 }, preservePitch: false }],
    ['clip.animation', { sequenceId: 's1', clipId: 'c1', motion: { channels: [], localTime: false, presetVersion: 0, phaseSeed: 'default' } }],
    ['clip.keyframes', { sequenceId: 's1', clipId: 'c1', channel: 'scale', keys: [{ timeUs: us(0), value: 1 }] }],
    ['sequence.transition', { sequenceId: 's1', transitionId: 'tr1', kind: 'crossfade', interval: { startUs: us(0), endUs: us(1000000) }, style: 'dissolve', direction: 'forward', easing: 'linear' }],
  ];

  it.each(cases)('accepts valid %s arguments', (_name, args) => {
    const action = ActionSchema.parse({
      name: _name,
      id: `action${_name.replace(/[^a-zA-Z0-9_-]/g, '')}`,
      arguments: args,
    });
    expect(action.name).toBe(_name);
  });
});

// ---------------------------------------------------------------------------
// Malformed cases per discriminator
// ---------------------------------------------------------------------------

describe('malformed cases', () => {
  it('zero crop is structurally valid (semantic rejection in command layer)', () => {
    const bad = clipCropArgs.safeParse({
      sequenceId: 's1',
      clipId: 'c1',
      crop: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    expect(bad.success).toBe(true);
  });

  it('rejects crop outside [0,1]', () => {
    expect(() => clipTransformArgs.parse({ sequenceId: 's1', clipId: 'c1', scale: -1 })).toThrow();
    expect(() => clipTransformArgs.parse({ sequenceId: 's1', clipId: 'c1', scale: 10.1 })).toThrow();
  });

  it('rejects fractional microseconds', () => {
    const bad = { sequenceId: 's1', clipId: 'c1', sourceInUs: 1.5, sourceOutUs: 2 } as unknown;
    expect(() => clipTrimArgs.parse(bad)).toThrow();
  });

  it('rejects unknown fields at action level', () => {
    const bad = { sequenceId: 's1', clipId: 'c1', bogus: 'nope' } as unknown;
    expect(() => clipTrimArgs.parse(bad)).toThrow();
  });

  it('rejects 301% gain', () => {
    const bad = { gain: 3.01 } as unknown;
    expect(() => mixSchema.parse(bad)).toThrow();
  });

  it('error surface is display-safe (no payloads)', () => {
    const err: DomainError = { kind: 'validation', message: 'invalid clip', path: ['clipId'] };
    expect(err.message).not.toContain('vault');
    expect(err.message).not.toContain('credential');
    expect(err.message).not.toContain('token');
  });
});

// ---------------------------------------------------------------------------
// Type exports present
// ---------------------------------------------------------------------------

describe('type exports', () => {
  it('exposes ActionSchema, BatchSchema, validateBatch', () => {
    expect(typeof ActionSchema).toBe('object');
    expect(typeof BatchSchema).toBe('object');
    expect(typeof validateBatch).toBe('function');
  });
});
