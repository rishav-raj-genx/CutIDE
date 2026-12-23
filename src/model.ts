/**
 * Versioned, serializable project model.
 *
 * Project holds a stable id, name, asset map and ordered independent sequences.
 * Sequences own an explicit canvas, rational frame rate, audio sample rate,
 * ordered tracks, transitions and output settings. Tracks have id, name,
 * compatible media kind, role, visibility, lock, mix and ordered clips. Clips
 * own id, asset and stream ids, timeline start, source interval, rational
 * positive rate, optional link group and typed properties. Stills own virtual
 * source intervals. Assets store validated technical metadata, an opaque vault
 * reference and generation.
 *
 * Paths, binary payloads, GPU resources, DOM objects, credentials and live
 * handles are kept outside project JSON. Revision lives outside snapshots.
 */

import { z } from 'zod';
import { us, rate, type Us, type Rate } from './time';

// ---------------------------------------------------------------------------
// Primitive branded types
// ---------------------------------------------------------------------------

const ProjectId = z.string().min(1);
const SequenceId = z.string().min(1);
const TrackId = z.string().min(1);
const ClipId = z.string().min(1);
const AssetId = z.string().min(1);
const StreamId = z.string().min(1);
const LinkGroupId = z.string().min(1);

// ---------------------------------------------------------------------------
// Shared value objects
// ---------------------------------------------------------------------------

const MixSchema = z.object({
  mute: z.boolean().default(false),
  solo: z.boolean().default(false),
  gain: z.number().min(0).max(3).finite().default(1),
  fadeInUs: z.nullable(z.number().int().nonnegative().safe()).default(null),
  fadeOutUs: z.nullable(z.number().int().nonnegative().safe()).default(null),
});

export type Mix = z.infer<typeof MixSchema>;

const RateSchema = z.object({
  numerator: z.number().int().positive().safe(),
  denominator: z.number().int().positive().safe(),
});

export type RateRecord = z.infer<typeof RateSchema>;

export function rateToRecord(r: Rate): RateRecord {
  return { numerator: r.numerator, denominator: r.denominator };
}

export function rateFromRecord(rec: RateRecord): Rate {
  return rate(rec.numerator, rec.denominator);
}

// ---------------------------------------------------------------------------
// Asset
// ---------------------------------------------------------------------------

const AssetSchema = z.object({
  id: AssetId,
  name: z.string().min(1).max(200),
  kind: z.enum(['video', 'audio', 'image']),
  durationUs: z.number().int().nonnegative().safe(),
  sampleRateHz: z.nullable(z.number().int().positive().safe().max(192000)).default(null),
  vaultRef: z.string().min(1),
  generation: z.number().int().nonnegative().safe().default(0),
  widthPx: z.nullable(z.number().int().positive().safe()).default(null),
  heightPx: z.nullable(z.number().int().positive().safe()).default(null),
});

export type Asset = z.infer<typeof AssetSchema>;

// ---------------------------------------------------------------------------
// Clip properties
// ---------------------------------------------------------------------------

const VisualSchema = z
  .object({
    crop: z
      .object({
        top: z.number().min(0).max(1).finite(),
        right: z.number().min(0).max(1).finite(),
        bottom: z.number().min(0).max(1).finite(),
        left: z.number().min(0).max(1).finite(),
      })
      .default({ top: 0, right: 0, bottom: 0, left: 0 }),
    anchor: z.object({ x: z.number().min(0).max(1).finite(), y: z.number().min(0).max(1).finite() }).default({ x: 0.5, y: 0.5 }),
    scale: z.number().min(0).max(10).finite().default(1),
    translation: z.object({ x: z.number().finite().safe().default(0), y: z.number().finite().safe().default(0) }),
    rotation: z.number().finite().safe().default(0),
    fit: z.enum(['contain', 'cover']).default('contain'),
    opacity: z.number().min(0).max(1).finite().default(1),
    blend: z.enum(['normal', 'multiply', 'screen', 'overlay']).default('normal'),
    rgb: z.object({
      r: z.number().min(0).max(2).finite().default(1),
      g: z.number().min(0).max(2).finite().default(1),
      b: z.number().min(0).max(2).finite().default(1),
    }),
    exposure: z.number().min(-3).max(3).finite().default(0),
    temperature: z.number().min(-1).max(1).finite().default(0),
    tint: z.number().min(-1).max(1).finite().default(0),
    brightness: z.number().min(0).max(2).finite().default(1),
    contrast: z.number().min(0).max(2).finite().default(1),
    saturation: z.number().min(0).max(2).finite().default(1),
    sharpness: z.number().min(0).max(2).finite().default(0),
    clarity: z.number().min(0).max(2).finite().default(0),
    vignette: z.number().min(0).max(1).finite().default(0),
    frozen: z.boolean().default(false),
  })
  .strict();

const MotionChannelSchema = z.object({
  key: z.string().min(1).max(100),
  easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out']).default('linear'),
  start: z.number().int().nonnegative().safe().default(0),
  duration: z.number().int().positive().safe(),
});

export type MotionChannel = z.infer<typeof MotionChannelSchema>;

const MotionSchema = z.object({
  channels: z.array(MotionChannelSchema).default([]),
  localTime: z.boolean().default(false),
  presetVersion: z.number().int().nonnegative().safe().default(0),
  phaseSeed: z.string().min(1).default('default'),
});

export type Motion = z.infer<typeof MotionSchema>;

const ClipPropertiesSchema = z
  .object({
    mix: MixSchema,
    visual: VisualSchema,
    motion: MotionSchema,
  })
  .strict();

export type ClipProperties = z.infer<typeof ClipPropertiesSchema>;

// ---------------------------------------------------------------------------
// Track
// ---------------------------------------------------------------------------

const TrackSchema = z.object({
  id: TrackId,
  name: z.string().min(1).max(100),
  kind: z.enum(['video', 'audio']),
  role: z.string().min(1).max(50).default('main'),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  mix: MixSchema.default({ mute: false, solo: false, gain: 1, fadeInUs: null, fadeOutUs: null }),
});

export type Track = z.infer<typeof TrackSchema>;

// ---------------------------------------------------------------------------
// Clip
// ---------------------------------------------------------------------------

const ClipSchema = z.object({
  id: ClipId,
  assetId: AssetId,
  streamId: StreamId,
  timelineStartUs: z.number().int().nonnegative().safe(),
  sourceInUs: z.number().int().nonnegative().safe(),
  sourceOutUs: z.number().int().nonnegative().safe(),
  rate: RateSchema,
  linkGroupId: z.nullable(LinkGroupId).default(null),
  properties: ClipPropertiesSchema,
});

export type Clip = z.infer<typeof ClipSchema>;

export function clipDurationUs(clip: Clip): Us {
  const span = clip.sourceOutUs - clip.sourceInUs;
  if (span < 0) {
    throw new Error(
      `CutIDE: clip ${clip.id} source out ${clip.sourceOutUs} is before in ${clip.sourceInUs}`
    );
  }
  const num = BigInt(span) * BigInt(clip.rate.numerator);
  const den = BigInt(clip.rate.denominator);
  const rounded = (num + den / 2n) / den;
  return us(Number(rounded));
}

// ---------------------------------------------------------------------------
// Transition
// ---------------------------------------------------------------------------

const TransitionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['cut', 'crossfade', 'wipe']).default('cut'),
  interval: z
    .object({
      startUs: z.number().int().nonnegative().safe(),
      endUs: z.number().int().nonnegative().safe(),
    })
    .refine((i) => i.endUs > i.startUs, 'transition end must be after start'),
  style: z.string().min(1).max(50).default('dissolve'),
  direction: z.enum(['forward', 'reverse']).default('forward'),
  easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out']).default('linear'),
});

export type Transition = z.infer<typeof TransitionSchema>;

// ---------------------------------------------------------------------------
// Sequence
// ---------------------------------------------------------------------------

const SequenceSchema = z.object({
  id: SequenceId,
  name: z.string().min(1).max(100),
  canvas: z.object({
    widthPx: z.number().int().positive().safe(),
    heightPx: z.number().int().positive().safe(),
  }),
  frameRate: RateSchema,
  sampleRateHz: z.number().int().positive().safe().default(48000),
  tracks: z.array(TrackSchema),
  clips: z.array(ClipSchema),
  transitions: z.array(TransitionSchema).default([]),
  linkGroups: z.array(
    z.object({
      id: LinkGroupId,
      memberIds: z.array(z.string().min(1)).min(1),
    })
  ).default([]),
});

export type Sequence = z.infer<typeof SequenceSchema>;

// ---------------------------------------------------------------------------
// Output settings
// ---------------------------------------------------------------------------

const OutputSettingsSchema = z.object({
  container: z.enum(['mp4', 'mov', 'mkv']).default('mp4'),
  videoCodec: z.string().min(1).default('h264'),
  audioCodec: z.string().min(1).default('aac'),
  widthPx: z.number().int().positive().safe().default(1920),
  heightPx: z.number().int().positive().safe().default(1080),
  frameRate: RateSchema.default({ numerator: 30, denominator: 1 }),
  sampleRateHz: z.number().int().positive().safe().default(48000),
});

export type OutputSettings = z.infer<typeof OutputSettingsSchema>;

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

const ProjectSchema = z
  .object({
    version: z.number().int().positive().safe().default(1),
    id: ProjectId,
    name: z.string().min(1).max(200),
    assets: z.record(AssetId, AssetSchema),
    sequences: z.array(SequenceSchema),
  })
  .strict();

export type Project = z.infer<typeof ProjectSchema>;

function assertUnique<T extends { id: string }>(items: T[], kind: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) {
      throw new Error(`CutIDE: duplicate ${kind} id "${item.id}"`);
    }
    seen.add(item.id);
  }
}

function assertClipSpanWithinAsset(
  clip: Clip,
  assets: Record<string, Asset>
): void {
  const asset = assets[clip.assetId];
  if (!asset) {
    throw new Error(
      `CutIDE: dangling asset reference: clip "${clip.id}" references unknown asset "${clip.assetId}"`
    );
  }
  if (clip.sourceOutUs > asset.durationUs) {
    throw new Error(
      `CutIDE: clip "${clip.id}" source out ${clip.sourceOutUs} exceeds asset duration ${asset.durationUs}`
    );
  }
}

function assertRateRange(clip: Clip): void {
  const n = clip.rate.numerator;
  const d = clip.rate.denominator;
  const value = n / d;
  if (value < 0.25 || value > 4) {
    throw new Error(
      `CutIDE: clip "${clip.id}" rate ${n}/${d} (${value}) is outside [1/4, 4]`
    );
  }
}

function assertNonOverlappingLane(clips: Clip[], kind: string): void {
  // Stable tie order: clip start (timeline position), then id. Clips have no
  // track assignment in this schema, so the whole timeline is treated as one
  // lane; overlapping spans on it are rejected (half-open [start, end)).
  const sorted = [...clips].sort(
    (a, b) =>
      a.timelineStartUs - b.timelineStartUs || a.id.localeCompare(b.id)
  );

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (!prev || !curr) {
      continue;
    }
    if (curr.timelineStartUs < prev.timelineStartUs + clipDurationUs(prev)) {
      throw new Error(
        `CutIDE: ${kind} overlap: clips "${prev.id}" and "${curr.id}" overlap on the same lane`
      );
    }
  }
}

function assertTransitionAdjacency(
  sequences: Sequence[],
  assets: Record<string, Asset>
): void {
  for (const sequence of sequences) {
    for (const transition of sequence.transitions) {
      const start = transition.interval.startUs;
      const end = transition.interval.endUs;
      if (end <= start) {
        throw new Error(
          `CutIDE: transition "${transition.id}" interval end ${end} is not after start ${start}`
        );
      }
      // Transition must sit on compatible adjacent layers: there must be a
      // clip whose span abuts the transition on each side (paired overlap).
      const left = sequence.clips.find(
        (c) => c.timelineStartUs + clipDurationUs(c) === start
      );
      const right = sequence.clips.find((c) => c.timelineStartUs === end);
      if (!left || !right) {
        throw new Error(
          `CutIDE: transition "${transition.id}" interval [${start},${end}) is not between adjacent clips`
        );
      }
      assertClipSpanWithinAsset(left, assets);
      assertClipSpanWithinAsset(right, assets);
    }
  }
}

export function validateProject(input: unknown): Project {
  const project = ProjectSchema.parse(input);

  assertUnique(Object.values(project.assets), 'asset');
  assertUnique(project.sequences, 'sequence');

  const assetMap = project.assets;

  for (const sequence of project.sequences) {
    assertUnique(sequence.tracks, 'track');
    assertUnique(sequence.clips, 'clip');
    assertUnique(sequence.transitions, 'transition');
    assertUnique(sequence.linkGroups, 'link group');

    const clipIds = new Set(sequence.clips.map((c) => c.id));
    const trackIds = new Set(sequence.tracks.map((t) => t.id));
    for (const linkGroup of sequence.linkGroups) {
      for (const memberId of linkGroup.memberIds) {
        if (!clipIds.has(memberId) && !trackIds.has(memberId)) {
          throw new Error(
            `CutIDE: link group "${linkGroup.id}" references unknown member "${memberId}"`
          );
        }
      }
    }

    for (const clip of sequence.clips) {
      if (!assetMap[clip.assetId]) {
        throw new Error(
          `CutIDE: dangling asset reference: clip "${clip.id}" references unknown asset "${clip.assetId}"`
        );
      }
      assertClipSpanWithinAsset(clip, assetMap);
      assertRateRange(clip);
      if (clip.sourceOutUs <= clip.sourceInUs) {
        throw new Error(
          `CutIDE: clip "${clip.id}" source out ${clip.sourceOutUs} is not after in ${clip.sourceInUs}`
        );
      }
    }

    assertNonOverlappingLane(sequence.clips, 'clip');
    assertTransitionAdjacency([sequence], assetMap);
  }

  return project;
}

export function emptyProject(id: string, name: string): Project {
  return {
    version: 1,
    id,
    name,
    assets: {},
    sequences: [],
  };
}
