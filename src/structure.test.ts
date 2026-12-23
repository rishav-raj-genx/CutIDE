import { describe, expect, it } from 'vitest';
import { us, rate } from './time';
import {
  reduceStructure,
  resolveRef,
  type StructuralAction,
  type ReduceResultOk,
  type ReduceResultFail,
} from './structure';
import { type Project, emptyProject, validateProject } from './model';

function okOf(result: ReduceResultOk | ReduceResultFail): ReduceResultOk {
  expect(result.ok).toBe(true);
  return result as ReduceResultOk;
}

function failOf(result: ReduceResultOk | ReduceResultFail): ReduceResultFail {
  expect(result.ok).toBe(false);
  return result as ReduceResultFail;
}

function baseProject(): Project {
  return emptyProject('proj1', 'Project 1');
}

function clipProperties() {
  return {
    mix: { mute: false, solo: false, gain: 1, fadeInUs: null, fadeOutUs: null },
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
}

function makeClip(id: string, timelineStartUs: number, sourceOutUs: number) {
  return {
    id,
    assetId: 'a1',
    streamId: 's1',
    timelineStartUs: us(timelineStartUs),
    sourceInUs: us(0),
    sourceOutUs: us(sourceOutUs),
    rate: rate(1, 1),
    linkGroupId: null,
    properties: clipProperties(),
  };
}

function projectWithClip(): Project {
  const project = baseProject();
  project.assets = {
    a1: {
      id: 'a1',
      name: 'Asset 1',
      kind: 'video',
      durationUs: us(240000000),
      sampleRateHz: null,
      vaultRef: 'vault://a1',
      generation: 0,
      widthPx: null,
      heightPx: null,
    },
  };
  const sequence: Project['sequences'][number] = {
    id: 'seq1',
    name: 'Sequence 1',
    canvas: { widthPx: 1920, heightPx: 1080 },
    frameRate: rate(30, 1),
    sampleRateHz: 48000,
    tracks: [
      {
        id: 't1',
        name: 'Video 1',
        kind: 'video',
        role: 'main',
        visible: true,
        locked: false,
        mix: { mute: false, solo: false, gain: 1, fadeInUs: null, fadeOutUs: null },
      },
    ],
    clips: [makeClip('c1', 0, 10000000)],
    transitions: [],
    linkGroups: [],
  };
  project.sequences = [sequence];
  return project;
}

// ---------------------------------------------------------------------------
// resolveRef
// ---------------------------------------------------------------------------

describe('resolveRef', () => {
  const context = {
    clipIds: ['c1', 'c2'],
    trackIds: ['t1'],
    sequenceIds: ['seq1'],
    assetIds: ['a1'],
  };

  it('resolves a plain string id that exists', () => {
    const result = resolveRef('c1', context);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.id).toBe('c1');
    }
  });

  it('resolves an output ref to its action id', () => {
    const result = resolveRef({ __outputRef: true, actionId: 'c2', output: 'clipId' }, context);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.id).toBe('c2');
    }
  });

  it('rejects unknown references', () => {
    const result = resolveRef('missing', context);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('notFound');
    }
  });
});

// ---------------------------------------------------------------------------
// Asset reductions
// ---------------------------------------------------------------------------

describe('asset reductions', () => {
  it('registers an asset', () => {
    const project = baseProject();
    const action: StructuralAction = {
      name: 'asset.register',
      id: 'act1',
      arguments: {
        assetId: 'a1',
        name: 'Video',
        kind: 'video',
        durationUs: us(240000000),
        sampleRateHz: null,
        vaultRef: 'vault://a1',
        generation: 0,
        widthPx: 1920,
        heightPx: 1080,
      },
    };
    const result = okOf(reduceStructure(project, action));
    const asset = result.project.assets['a1'];
    expect(asset).toBeDefined();
    if (asset) {
      expect(asset.name).toBe('Video');
    }
    expect(result.delta.added.some((a) => a.kind === 'asset' && a.id === 'a1')).toBe(true);
  });

  it('rejects duplicate asset id', () => {
    const project = baseProject();
    project.assets = {
      a1: {
        id: 'a1',
        name: 'Existing',
        kind: 'video',
        durationUs: us(10000000),
        sampleRateHz: null,
        vaultRef: 'vault://a1',
        generation: 0,
        widthPx: null,
        heightPx: null,
      },
    };
    const action: StructuralAction = {
      name: 'asset.register',
      id: 'act2',
      arguments: {
        assetId: 'a1',
        name: 'Dup',
        kind: 'video',
        durationUs: us(10000000),
        sampleRateHz: null,
        vaultRef: 'vault://a1',
        generation: 0,
        widthPx: null,
        heightPx: null,
      },
    };
    const result = failOf(reduceStructure(project, action));
    expect(result.error.kind).toBe('conflict');
  });

  it('removes an unreferenced asset', () => {
    const project = baseProject();
    project.assets = {
      a1: {
        id: 'a1',
        name: 'Unused',
        kind: 'video',
        durationUs: us(10000000),
        sampleRateHz: null,
        vaultRef: 'vault://a1',
        generation: 0,
        widthPx: null,
        heightPx: null,
      },
    };
    const action: StructuralAction = {
      name: 'asset.remove',
      id: 'act3',
      arguments: { assetId: 'a1' },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.assets['a1']).toBeUndefined();
    expect(result.delta.removed.some((r) => r.kind === 'asset' && r.id === 'a1')).toBe(true);
  });

  it('rejects removing a referenced asset', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'asset.remove',
      id: 'act4',
      arguments: { assetId: 'a1' },
    };
    const result = failOf(reduceStructure(project, action));
    expect(result.error.kind).toBe('conflict');
  });

  it('relinks an asset', () => {
    const project = baseProject();
    project.assets = {
      a1: {
        id: 'a1',
        name: 'Video',
        kind: 'video',
        durationUs: us(10000000),
        sampleRateHz: null,
        vaultRef: 'vault://a1',
        generation: 0,
        widthPx: null,
        heightPx: null,
      },
    };
    const action: StructuralAction = {
      name: 'asset.relink',
      id: 'act5',
      arguments: { assetId: 'a1', vaultRef: 'vault://new' },
    };
    const result = okOf(reduceStructure(project, action));
    const asset = result.project.assets['a1'];
    expect(asset).toBeDefined();
    if (asset) {
      expect(asset.vaultRef).toBe('vault://new');
    }
    expect(result.delta.modified.some((m) => m.kind === 'asset' && m.id === 'a1')).toBe(true);
  });

  it('relinks a missing asset', () => {
    const project = baseProject();
    const action: StructuralAction = {
      name: 'asset.relink',
      id: 'act6',
      arguments: { assetId: 'missing', vaultRef: 'vault://new' },
    };
    const result = failOf(reduceStructure(project, action));
    expect(result.error.kind).toBe('notFound');
  });
});

// ---------------------------------------------------------------------------
// Sequence reductions
// ---------------------------------------------------------------------------

describe('sequence reductions', () => {
  it('creates a sequence', () => {
    const project = baseProject();
    const action: StructuralAction = {
      name: 'sequence.create',
      id: 'act1',
      arguments: {
        sequenceId: 'seq1',
        name: 'Sequence 1',
        canvas: { widthPx: 1920, heightPx: 1080 },
        frameRate: { numerator: 30, denominator: 1 },
        sampleRateHz: 48000,
      },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.sequences.length).toBe(1);
    const seq0 = result.project.sequences[0];
    expect(seq0).toBeDefined();
    if (seq0) {
      expect(seq0.name).toBe('Sequence 1');
    }
    expect(result.delta.added.some((a) => a.kind === 'sequence')).toBe(true);
  });

  it('rejects duplicate sequence id', () => {
    const project = baseProject();
    project.sequences = [
      {
        id: 'seq1',
        name: 'Existing',
        canvas: { widthPx: 1920, heightPx: 1080 },
        frameRate: rate(30, 1),
        sampleRateHz: 48000,
        tracks: [],
        clips: [],
        transitions: [],
        linkGroups: [],
      },
    ];
    const action: StructuralAction = {
      name: 'sequence.create',
      id: 'act2',
      arguments: {
        sequenceId: 'seq1',
        name: 'Dup',
        canvas: { widthPx: 1920, heightPx: 1080 },
        frameRate: { numerator: 30, denominator: 1 },
        sampleRateHz: 48000,
      },
    };
    const result = failOf(reduceStructure(project, action));
    expect(result.error.kind).toBe('conflict');
  });

  it('duplicates a sequence with remapped id', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'sequence.duplicate',
      id: 'act3',
      arguments: { sequenceId: 'seq1', newSequenceId: 'seq2' },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.sequences.length).toBe(2);
    const dup = result.project.sequences.find((s) => s.id === 'seq2');
    expect(dup).toBeDefined();
    if (dup) {
      const firstClip = dup.clips[0];
      expect(firstClip).toBeDefined();
      if (firstClip) {
        expect(firstClip.id).toBe('c1');
      }
    }
    expect(result.delta.added.some((a) => a.kind === 'sequence' && a.id === 'seq2')).toBe(true);
  });

  it('rejects removing the last sequence', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'sequence.remove',
      id: 'act4',
      arguments: { sequenceId: 'seq1' },
    };
    const result = failOf(reduceStructure(project, action));
    expect(result.error.kind).toBe('conflict');
  });

  it('configures a sequence', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'sequence.configure',
      id: 'act5',
      arguments: { sequenceId: 'seq1', name: 'Renamed' },
    };
    const result = okOf(reduceStructure(project, action));
    const seq0 = result.project.sequences[0];
    expect(seq0).toBeDefined();
    if (seq0) {
      expect(seq0.name).toBe('Renamed');
    }
    expect(result.delta.modified.some((m) => m.kind === 'sequence' && m.id === 'seq1')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Track reductions
// ---------------------------------------------------------------------------

describe('track reductions', () => {
  it('adds a track', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'track.add',
      id: 'act1',
      arguments: {
        sequenceId: 'seq1',
        trackId: 't2',
        name: 'Audio 1',
        kind: 'audio',
        role: 'main',
        visible: true,
        locked: false,
        mix: { mute: false, solo: false, gain: 1, fadeInUs: null, fadeOutUs: null },
      },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.sequences[0].tracks.length).toBe(2);
    expect(result.delta.added.some((a) => a.kind === 'track' && a.id === 't2')).toBe(true);
  });

  it('removes a track', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'track.remove',
      id: 'act2',
      arguments: { sequenceId: 'seq1', trackId: 't1' },
    };
    const result = okOf(reduceStructure(project, action));
    const tracks = result.project.sequences[0].tracks;
    expect(tracks.length).toBe(0);
    expect(result.delta.removed.some((r) => r.kind === 'track' && r.id === 't1')).toBe(true);
  });

  it('renames a track', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'track.rename',
      id: 'act3',
      arguments: { sequenceId: 'seq1', trackId: 't1', name: 'Video Main' },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.sequences[0].tracks[0].name).toBe('Video Main');
  });

  it('reorders tracks', () => {
    const project = projectWithClip();
    const withTwo = okOf(
      reduceStructure(project, {
        name: 'track.add',
        id: 'a',
        arguments: {
          sequenceId: 'seq1',
          trackId: 't2',
          name: 'Audio',
          kind: 'audio',
          role: 'main',
          visible: true,
          locked: false,
          mix: { mute: false, solo: false, gain: 1, fadeInUs: null, fadeOutUs: null },
        },
      })
    );
    const action: StructuralAction = {
      name: 'track.reorder',
      id: 'act4',
      arguments: { sequenceId: 'seq1', trackId: 't2', index: 0 },
    };
    const result = okOf(reduceStructure(withTwo.project, action));
    expect(result.project.sequences[0].tracks[0].id).toBe('t2');
  });

  it('locks a track', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'track.lock',
      id: 'act5',
      arguments: { sequenceId: 'seq1', trackId: 't1', locked: true },
    };
    const result = okOf(reduceStructure(project, action));
    const lockedTrack = result.project.sequences[0].tracks[0];
    expect(lockedTrack).toBeDefined();
    if (lockedTrack) {
      expect(lockedTrack.locked).toBe(true);
    }
  });

  it('sets visibility and role', () => {
    const project = projectWithClip();
    const vis = okOf(
      reduceStructure(project, {
        name: 'track.setVisibility',
        id: 'a',
        arguments: { sequenceId: 'seq1', trackId: 't1', visible: false },
      })
    );
    expect(vis.project.sequences[0].tracks[0].visible).toBe(false);
    const role = okOf(
      reduceStructure(vis.project, {
        name: 'track.setRole',
        id: 'b',
        arguments: { sequenceId: 'seq1', trackId: 't1', role: 'voiceover' },
      })
    );
    expect(role.project.sequences[0].tracks[0].role).toBe('voiceover');
  });
});

// ---------------------------------------------------------------------------
// Clip reductions
// ---------------------------------------------------------------------------

describe('clip reductions', () => {
  it('inserts a clip', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'clip.insert',
      id: 'act1',
      arguments: {
        sequenceId: 'seq1',
        trackId: 't1',
        clipId: 'c2',
        assetId: 'a1',
        streamId: 's1',
        timelineStartUs: us(10000000),
        sourceInUs: us(0),
        sourceOutUs: us(5000000),
        rate: rate(1, 1),
        linkGroupId: null,
        properties: clipProperties(),
      },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.sequences[0].clips.length).toBe(2);
    expect(result.delta.added.some((a) => a.kind === 'clip' && a.id === 'c2')).toBe(true);
  });

  it('rejects inserting with missing asset', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'clip.insert',
      id: 'act2',
      arguments: {
        sequenceId: 'seq1',
        trackId: 't1',
        clipId: 'c2',
        assetId: 'missing',
        streamId: 's1',
        timelineStartUs: us(0),
        sourceInUs: us(0),
        sourceOutUs: us(5000000),
        rate: rate(1, 1),
        linkGroupId: null,
        properties: clipProperties(),
      },
    };
    const result = failOf(reduceStructure(project, action));
    expect(result.error.kind).toBe('notFound');
  });

  it('trims a clip', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'clip.trim',
      id: 'act3',
      arguments: { sequenceId: 'seq1', clipId: 'c1', sourceInUs: us(1000000), sourceOutUs: us(9000000) },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.sequences[0].clips[0].sourceInUs).toBe(us(1000000));
    expect(result.project.sequences[0].clips[0].sourceOutUs).toBe(us(9000000));
  });

  it('rejects out-of-range trim', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'clip.trim',
      id: 'act4',
      arguments: { sequenceId: 'seq1', clipId: 'c1', sourceInUs: us(0), sourceOutUs: us(300000000) },
    };
    const result = failOf(reduceStructure(project, action));
    expect(result.error.kind).toBe('validation');
  });

  it('splits a clip into left/right handles', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'clip.split',
      id: 'act5',
      arguments: { sequenceId: 'seq1', clipId: 'c1', atUs: us(5000000), rightClipId: 'right' },
    };
    const result = okOf(reduceStructure(project, action));
    const clips = result.project.sequences[0].clips;
    expect(clips.length).toBe(2);
    const left = clips.find((c) => c.id === 'c1-L');
    const right = clips.find((c) => c.id === 'right');
    expect(left).toBeDefined();
    expect(right).toBeDefined();
    if (left && right) {
      expect(left.sourceOutUs).toBe(right.sourceInUs);
    }
    expect(result.delta.handles.some((h) => h.from === 'c1' && h.to === 'c1-L')).toBe(true);
    expect(result.delta.handles.some((h) => h.from === 'c1' && h.to === 'right')).toBe(true);
    expect(result.delta.removed.some((r) => r.kind === 'clip' && r.id === 'c1')).toBe(true);
  });

  it('deletes a clip', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'clip.delete',
      id: 'act6',
      arguments: { sequenceId: 'seq1', clipId: 'c1' },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.sequences[0].clips.length).toBe(0);
    expect(result.delta.removed.some((r) => r.kind === 'clip' && r.id === 'c1')).toBe(true);
  });

  it('moves a clip', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'clip.move',
      id: 'act7',
      arguments: { sequenceId: 'seq1', clipId: 'c1', timelineStartUs: us(20000000) },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.sequences[0].clips[0].timelineStartUs).toBe(us(20000000));
  });

  it('duplicates a clip', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'clip.duplicate',
      id: 'act8',
      arguments: { sequenceId: 'seq1', clipId: 'c1', newClipId: 'c2' },
    };
    const result = okOf(reduceStructure(project, action));
    expect(result.project.sequences[0].clips.length).toBe(2);
    expect(result.project.sequences[0].clips.some((c) => c.id === 'c2')).toBe(true);
  });

  it('links and unlinks a clip', () => {
    const project = projectWithClip();
    project.sequences[0].linkGroups = [{ id: 'g1', memberIds: ['c1'] }];
    const link = okOf(
      reduceStructure(project, {
        name: 'clip.link',
        id: 'a',
        arguments: { sequenceId: 'seq1', clipId: 'c1', linkGroupId: 'g1' },
      })
    );
    expect(link.project.sequences[0].clips[0].linkGroupId).toBe('g1');
    const unlink = okOf(
      reduceStructure(link.project, {
        name: 'clip.unlink',
        id: 'b',
        arguments: { sequenceId: 'seq1', clipId: 'c1' },
      })
    );
    expect(unlink.project.sequences[0].clips[0].linkGroupId).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Ripple delete range
// ---------------------------------------------------------------------------

describe('ripple delete range', () => {
  it('[190s,195s) on 240s yields right fragment at source 195s on timeline 190s', () => {
    const project = projectWithClip();
    project.sequences[0].clips[0].sourceOutUs = us(240000000);
    const action: StructuralAction = {
      name: 'ripple.deleteRange',
      id: 'act1',
      arguments: { sequenceId: 'seq1', startUs: us(190000000), endUs: us(195000000) },
    };
    const result = okOf(reduceStructure(project, action));
    const clips = result.project.sequences[0].clips;
    expect(clips.length).toBe(2);
    const right = clips.find((c) => c.id === 'c1-R');
    expect(right).toBeDefined();
    if (right) {
      expect(right.timelineStartUs).toBe(us(190000000));
      expect(right.sourceInUs).toBe(us(195000000));
      expect(right.sourceOutUs).toBe(us(240000000));
    }
    const left = clips.find((c) => c.id === 'c1-L');
    expect(left).toBeDefined();
    if (left) {
      expect(left.timelineStartUs).toBe(us(0));
      expect(left.sourceOutUs).toBe(us(190000000));
    }
    expect(result.delta.modified.some((m) => m.kind === 'clip' && m.id === 'c1')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Concatenate
// ---------------------------------------------------------------------------

describe('concatenate', () => {
  it('butt-joins clips preserving provenance', () => {
    const project = projectWithClip();
    project.sequences[0].clips = [
      makeClip('c1', 0, 10000000),
      { ...makeClip('c2', 10000000, 5000000) },
    ];
    const action: StructuralAction = {
      name: 'clip.concatenate',
      id: 'act1',
      arguments: { sequenceId: 'seq1', clipIds: ['c1', 'c2'], gapUs: 0 },
    };
    const result = okOf(reduceStructure(project, action));
    const clips = result.project.sequences[0].clips;
    const concatClips = clips.filter((c) => c.id.endsWith('-concat'));
    expect(concatClips.length).toBe(2);
    expect(concatClips[0].timelineStartUs).toBe(us(0));
    expect(concatClips[1].timelineStartUs).toBe(us(10000000));
  });

  it('rejects fewer than two clips', () => {
    const project = projectWithClip();
    const action: StructuralAction = {
      name: 'clip.concatenate',
      id: 'act2',
      arguments: { sequenceId: 'seq1', clipIds: ['c1'] },
    };
    const result = failOf(reduceStructure(project, action));
    expect(result.error.kind).toBe('validation');
  });
});

// ---------------------------------------------------------------------------
// Errors and immutability
// ---------------------------------------------------------------------------

describe('errors and immutability', () => {
  it('does not mutate the input project', () => {
    const project = projectWithClip();
    const before = JSON.stringify(project);
    const action: StructuralAction = {
      name: 'clip.trim',
      id: 'act1',
      arguments: { sequenceId: 'seq1', clipId: 'c1', sourceInUs: us(1000000), sourceOutUs: us(9000000) },
    };
    reduceStructure(project, action);
    expect(JSON.stringify(project)).toBe(before);
  });

  it('rejects unknown structural action', () => {
    const project = projectWithClip();
    const action = {
      name: 'asset.register',
      id: 'act1',
      arguments: {},
    } as StructuralAction;
    const result = failOf(reduceStructure(project, action));
    expect(result.error.kind).toBe('validation');
  });

  it('round-trips through validateProject', () => {
    const project = baseProject();
    const action: StructuralAction = {
      name: 'sequence.create',
      id: 'act1',
      arguments: {
        sequenceId: 'seq1',
        name: 'Sequence 1',
        canvas: { widthPx: 1920, heightPx: 1080 },
        frameRate: { numerator: 30, denominator: 1 },
        sampleRateHz: 48000,
      },
    };
    const result = okOf(reduceStructure(project, action));
    expect(() => validateProject(result.project)).not.toThrow();
  });
});
