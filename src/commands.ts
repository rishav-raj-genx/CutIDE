/**
 * Command vocabulary for CutIDE.
 *
 * Defines the strict discriminated action union and batch envelope for
 * reversible project edits. All times are integer microseconds (Us); seconds
 * exist at the adapter boundary only and are converted by the host before
 * validation. External requests (selection, transport, import, export, save,
 * preset, backup, undo/redo, playback, provider setup, external jobs) live in
 * the separate HostIntent contract and are not part of Action or Batch.
 */

import { z } from 'zod';
import { us, type Us, rate, type Rate } from './time';

// ---------------------------------------------------------------------------
// Domain error
// ---------------------------------------------------------------------------

export type DomainErrorKind =
  | 'validation'
  | 'notFound'
  | 'conflict'
  | 'unavailable'
  | 'staleRevision'
  | 'encoding';

export interface DomainError {
  readonly kind: DomainErrorKind;
  readonly message: string;
  readonly path?: readonly string[];
}

function error(kind: DomainErrorKind, message: string, path?: readonly string[]): DomainError {
  return path === undefined ? { kind, message } : { kind, message, path };
}

// ---------------------------------------------------------------------------
// Id grammar
// ---------------------------------------------------------------------------

const ID_GRAMMAR = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/;

const idSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(ID_GRAMMAR, 'id must match ^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$');

// Branded id types (nominal, erased at runtime).
export type BatchId = string & { readonly __BatchId: unique symbol };
export type ActionId = string & { readonly __ActionId: unique symbol };
export type SequenceId = string & { readonly __SequenceId: unique symbol };
export type TrackId = string & { readonly __TrackId: unique symbol };
export type ClipId = string & { readonly __ClipId: unique symbol };
export type AssetId = string & { readonly __AssetId: unique symbol };
export type StreamId = string & { readonly __StreamId: unique symbol };
export type LinkGroupId = string & { readonly __LinkGroupId: unique symbol };
export type TransitionId = string & { readonly __TransitionId: unique symbol };

// ---------------------------------------------------------------------------
// Output references (backward-only within a batch)
// ---------------------------------------------------------------------------

export type OutputKind = 'clipId' | 'trackId' | 'sequenceId' | 'assetId' | 'transitionId';

export interface OutputRef {
  readonly __outputRef: true;
  readonly actionId: string;
  readonly output: OutputKind;
}

export type IdRef = string | OutputRef;

const outputRefSchema = z.object({
  __outputRef: z.literal(true),
  actionId: idSchema,
  output: z.enum(['clipId', 'trackId', 'sequenceId', 'assetId', 'transitionId']),
});

const idRefSchema = z.union([idSchema, outputRefSchema]);

// ---------------------------------------------------------------------------
// Shared value schemas
// ---------------------------------------------------------------------------

const usSchema = z.number().int().nonnegative().safe().transform((v) => us(v) as Us);

const rateSchema = z
  .object({
    numerator: z.number().int().positive().safe(),
    denominator: z.number().int().positive().safe(),
  })
  .transform(({ numerator, denominator }) => rate(numerator, denominator) as Rate);

const mixSchema = z.object({
  mute: z.boolean(),
  solo: z.boolean(),
  gain: z.number().min(0).max(3).finite(),
  fadeInUs: z.nullable(usSchema),
  fadeOutUs: z.nullable(usSchema),
});

export { mixSchema, clipTrimArgs };

const visualSchema = z.object({
  crop: z
    .object({
      top: z.number().min(0).max(1).finite(),
      right: z.number().min(0).max(1).finite(),
      bottom: z.number().min(0).max(1).finite(),
      left: z.number().min(0).max(1).finite(),
    }),
  anchor: z.object({ x: z.number().min(0).max(1).finite(), y: z.number().min(0).max(1).finite() }),
  scale: z.number().min(0).max(10).finite(),
  translation: z.object({ x: z.number().finite().safe(), y: z.number().finite().safe() }),
  rotation: z.number().finite().safe(),
  fit: z.enum(['contain', 'cover']),
  opacity: z.number().min(0).max(1).finite(),
  blend: z.enum(['normal', 'multiply', 'screen', 'overlay']),
  rgb: z.object({ r: z.number().min(0).max(2).finite(), g: z.number().min(0).max(2).finite(), b: z.number().min(0).max(2).finite() }),
  exposure: z.number().min(-3).max(3).finite(),
  temperature: z.number().min(-1).max(1).finite(),
  tint: z.number().min(-1).max(1).finite(),
  brightness: z.number().min(0).max(2).finite(),
  contrast: z.number().min(0).max(2).finite(),
  saturation: z.number().min(0).max(2).finite(),
  sharpness: z.number().min(0).max(2).finite(),
  clarity: z.number().min(0).max(2).finite(),
  vignette: z.number().min(0).max(1).finite(),
  frozen: z.boolean(),
});

const motionChannelSchema = z.object({
  key: z.string().min(1).max(100),
  easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out']),
  start: z.number().int().nonnegative().safe(),
  duration: z.number().int().positive().safe(),
});

const motionSchema = z.object({
  channels: z.array(motionChannelSchema),
  localTime: z.boolean(),
  presetVersion: z.number().int().nonnegative().safe(),
  phaseSeed: z.string().min(1),
});

const canvasSchema = z.object({
  widthPx: z.number().int().positive().safe(),
  heightPx: z.number().int().positive().safe(),
});

const clipPropertiesSchema = z.object({
  mix: mixSchema,
  visual: visualSchema,
  motion: motionSchema,
});

// ---------------------------------------------------------------------------
// Prototype key guard
// ---------------------------------------------------------------------------

const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function hasPrototypeKey(value: unknown): boolean {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some(hasPrototypeKey);
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (PROTOTYPE_KEYS.has(key)) {
      return true;
    }
    if (hasPrototypeKey(obj[key])) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Action argument schemas
// ---------------------------------------------------------------------------

const assetRegisterArgs = z.object({
  assetId: idSchema,
  name: z.string().min(1).max(200),
  kind: z.enum(['video', 'audio', 'image']),
  durationUs: usSchema,
  sampleRateHz: z.nullable(z.number().int().positive().safe().max(192000)),
  vaultRef: z.string().min(1),
  generation: z.number().int().nonnegative().safe(),
  widthPx: z.nullable(z.number().int().positive().safe()),
  heightPx: z.nullable(z.number().int().positive().safe()),
});

const assetRemoveArgs = z.object({
  assetId: idSchema,
});

const assetRelinkArgs = z.object({
  assetId: idSchema,
  vaultRef: z.string().min(1),
});

const sequenceCreateArgs = z.object({
  sequenceId: idSchema,
  name: z.string().min(1).max(100),
  canvas: canvasSchema,
  frameRate: rateSchema,
  sampleRateHz: z.number().int().positive().safe(),
});

const sequenceDuplicateArgs = z.object({
  sequenceId: idSchema,
  newSequenceId: idSchema,
});

const sequenceRemoveArgs = z.object({
  sequenceId: idSchema,
});

const sequenceConfigureArgs = z.object({
  sequenceId: idSchema,
  name: z.string().min(1).max(100).optional(),
  canvas: canvasSchema.optional(),
  frameRate: rateSchema.optional(),
  sampleRateHz: z.number().int().positive().safe().optional(),
});

const trackAddArgs = z.object({
  sequenceId: idSchema,
  trackId: idSchema,
  name: z.string().min(1).max(100),
  kind: z.enum(['video', 'audio']),
  role: z.string().min(1).max(50),
  visible: z.boolean(),
  locked: z.boolean(),
  mix: mixSchema,
});

const trackRemoveArgs = z.object({
  sequenceId: idSchema,
  trackId: idSchema,
});

const trackRenameArgs = z.object({
  sequenceId: idSchema,
  trackId: idSchema,
  name: z.string().min(1).max(100),
});

const trackReorderArgs = z.object({
  sequenceId: idSchema,
  trackId: idSchema,
  index: z.number().int().nonnegative().safe(),
});

const trackLockArgs = z.object({
  sequenceId: idSchema,
  trackId: idSchema,
  locked: z.boolean(),
});

const trackSetVisibilityArgs = z.object({
  sequenceId: idSchema,
  trackId: idSchema,
  visible: z.boolean(),
});

const trackSetRoleArgs = z.object({
  sequenceId: idSchema,
  trackId: idSchema,
  role: z.string().min(1).max(50),
});

const clipInsertArgs = z.object({
  sequenceId: idSchema,
  trackId: idSchema,
  clipId: idSchema,
  assetId: idSchema,
  streamId: idSchema,
  timelineStartUs: usSchema,
  sourceInUs: usSchema,
  sourceOutUs: usSchema,
  rate: rateSchema,
  linkGroupId: z.nullable(idSchema),
  properties: clipPropertiesSchema,
});

const clipTrimArgs = z.object({
  sequenceId: idSchema,
  clipId: idRefSchema,
  sourceInUs: usSchema,
  sourceOutUs: usSchema,
});

const clipSplitArgs = z.object({
  sequenceId: idSchema,
  clipId: idRefSchema,
  atUs: usSchema,
  rightClipId: idSchema,
});

const clipDeleteArgs = z.object({
  sequenceId: idSchema,
  clipId: idRefSchema,
});

const clipMoveArgs = z.object({
  sequenceId: idSchema,
  clipId: idRefSchema,
  timelineStartUs: usSchema,
});

const clipConcatenateArgs = z.object({
  sequenceId: idSchema,
  clipIds: z.array(idRefSchema).min(2),
  gapUs: usSchema.optional(),
});

const clipDuplicateArgs = z.object({
  sequenceId: idSchema,
  clipId: idRefSchema,
  newClipId: idSchema,
});

const clipLinkArgs = z.object({
  sequenceId: idSchema,
  clipId: idRefSchema,
  linkGroupId: idSchema,
});

const clipUnlinkArgs = z.object({
  sequenceId: idSchema,
  clipId: idRefSchema,
});

const rippleDeleteRangeArgs = z.object({
  sequenceId: idSchema,
  startUs: usSchema,
  endUs: usSchema,
});

const clipCropArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  crop: z.object({
    top: z.number().min(0).max(1).finite(),
    right: z.number().min(0).max(1).finite(),
    bottom: z.number().min(0).max(1).finite(),
    left: z.number().min(0).max(1).finite(),
  }),
});

export { clipCropArgs };

const clipTransformArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  anchor: z.object({ x: z.number().min(0).max(1).finite(), y: z.number().min(0).max(1).finite() }).optional(),
  scale: z.number().min(0).max(10).finite().optional(),
  translation: z.object({ x: z.number().finite().safe(), y: z.number().finite().safe() }).optional(),
  rotation: z.number().finite().safe().optional(),
  fit: z.enum(['contain', 'cover']).optional(),
});

export { clipTransformArgs };

const clipBlendArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  blend: z.enum(['normal', 'multiply', 'screen', 'overlay']),
  opacity: z.number().min(0).max(1).finite().optional(),
});

const clipOpacityArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  opacity: z.number().min(0).max(1).finite(),
});

const clipColorArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  rgb: z.object({ r: z.number().min(0).max(2).finite(), g: z.number().min(0).max(2).finite(), b: z.number().min(0).max(2).finite() }).optional(),
  exposure: z.number().min(-3).max(3).finite().optional(),
  temperature: z.number().min(-1).max(1).finite().optional(),
  tint: z.number().min(-1).max(1).finite().optional(),
  brightness: z.number().min(0).max(2).finite().optional(),
  contrast: z.number().min(0).max(2).finite().optional(),
  saturation: z.number().min(0).max(2).finite().optional(),
  sharpness: z.number().min(0).max(2).finite().optional(),
  clarity: z.number().min(0).max(2).finite().optional(),
  vignette: z.number().min(0).max(1).finite().optional(),
});

const clipFilterArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  filter: z.string().min(1).max(100),
  params: z.record(z.string(), z.unknown()).default({}),
});

const clipMixArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  mute: z.boolean().optional(),
  solo: z.boolean().optional(),
  gain: z.number().min(0).max(3).finite().optional(),
  fadeInUs: z.nullable(usSchema).optional(),
  fadeOutUs: z.nullable(usSchema).optional(),
});

const clipSpeedArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  rate: rateSchema,
  preservePitch: z.boolean(),
});

const clipAnimationArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  motion: motionSchema,
});

const clipKeyframesArgs = z.object({
  sequenceId: idSchema,
  clipId: idSchema,
  channel: z.string().min(1).max(100),
  keys: z
    .array(
      z.object({
        timeUs: usSchema,
        value: z.number().finite().safe(),
      })
    )
    .min(1),
});

const sequenceTransitionArgs = z.object({
  sequenceId: idSchema,
  transitionId: idSchema,
  kind: z.enum(['cut', 'crossfade', 'wipe']),
  interval: z.object({
    startUs: usSchema,
    endUs: usSchema,
  }),
  style: z.string().min(1).max(50),
  direction: z.enum(['forward', 'reverse']),
  easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out']),
});

// ---------------------------------------------------------------------------
// Action discriminated union
// ---------------------------------------------------------------------------

export const ActionSchema = z.discriminatedUnion('name', [
  // ----- Assets -----
  z.object({
    name: z.literal('asset.register'),
    id: idSchema,
    arguments: assetRegisterArgs,
  }),
  z.object({
    name: z.literal('asset.remove'),
    id: idSchema,
    arguments: assetRemoveArgs,
  }),
  z.object({
    name: z.literal('asset.relink'),
    id: idSchema,
    arguments: assetRelinkArgs,
  }),
  // ----- Sequences -----
  z.object({
    name: z.literal('sequence.create'),
    id: idSchema,
    arguments: sequenceCreateArgs,
  }),
  z.object({
    name: z.literal('sequence.duplicate'),
    id: idSchema,
    arguments: sequenceDuplicateArgs,
  }),
  z.object({
    name: z.literal('sequence.remove'),
    id: idSchema,
    arguments: sequenceRemoveArgs,
  }),
  z.object({
    name: z.literal('sequence.configure'),
    id: idSchema,
    arguments: sequenceConfigureArgs,
  }),
  // ----- Tracks -----
  z.object({
    name: z.literal('track.add'),
    id: idSchema,
    arguments: trackAddArgs,
  }),
  z.object({
    name: z.literal('track.remove'),
    id: idSchema,
    arguments: trackRemoveArgs,
  }),
  z.object({
    name: z.literal('track.rename'),
    id: idSchema,
    arguments: trackRenameArgs,
  }),
  z.object({
    name: z.literal('track.reorder'),
    id: idSchema,
    arguments: trackReorderArgs,
  }),
  z.object({
    name: z.literal('track.lock'),
    id: idSchema,
    arguments: trackLockArgs,
  }),
  z.object({
    name: z.literal('track.setVisibility'),
    id: idSchema,
    arguments: trackSetVisibilityArgs,
  }),
  z.object({
    name: z.literal('track.setRole'),
    id: idSchema,
    arguments: trackSetRoleArgs,
  }),
  // ----- Clips -----
  z.object({
    name: z.literal('clip.insert'),
    id: idSchema,
    arguments: clipInsertArgs,
  }),
  z.object({
    name: z.literal('clip.trim'),
    id: idSchema,
    arguments: clipTrimArgs,
  }),
  z.object({
    name: z.literal('clip.split'),
    id: idSchema,
    arguments: clipSplitArgs,
  }),
  z.object({
    name: z.literal('clip.delete'),
    id: idSchema,
    arguments: clipDeleteArgs,
  }),
  z.object({
    name: z.literal('clip.move'),
    id: idSchema,
    arguments: clipMoveArgs,
  }),
  z.object({
    name: z.literal('clip.concatenate'),
    id: idSchema,
    arguments: clipConcatenateArgs,
  }),
  z.object({
    name: z.literal('clip.duplicate'),
    id: idSchema,
    arguments: clipDuplicateArgs,
  }),
  z.object({
    name: z.literal('clip.link'),
    id: idSchema,
    arguments: clipLinkArgs,
  }),
  z.object({
    name: z.literal('clip.unlink'),
    id: idSchema,
    arguments: clipUnlinkArgs,
  }),
  // ----- Special -----
  z.object({
    name: z.literal('ripple.deleteRange'),
    id: idSchema,
    arguments: rippleDeleteRangeArgs,
  }),
  // ----- Edits -----
  z.object({
    name: z.literal('clip.crop'),
    id: idSchema,
    arguments: clipCropArgs,
  }),
  z.object({
    name: z.literal('clip.transform'),
    id: idSchema,
    arguments: clipTransformArgs,
  }),
  z.object({
    name: z.literal('clip.blend'),
    id: idSchema,
    arguments: clipBlendArgs,
  }),
  z.object({
    name: z.literal('clip.opacity'),
    id: idSchema,
    arguments: clipOpacityArgs,
  }),
  z.object({
    name: z.literal('clip.color'),
    id: idSchema,
    arguments: clipColorArgs,
  }),
  z.object({
    name: z.literal('clip.filter'),
    id: idSchema,
    arguments: clipFilterArgs,
  }),
  z.object({
    name: z.literal('clip.mix'),
    id: idSchema,
    arguments: clipMixArgs,
  }),
  z.object({
    name: z.literal('clip.speed'),
    id: idSchema,
    arguments: clipSpeedArgs,
  }),
  z.object({
    name: z.literal('clip.animation'),
    id: idSchema,
    arguments: clipAnimationArgs,
  }),
  z.object({
    name: z.literal('clip.keyframes'),
    id: idSchema,
    arguments: clipKeyframesArgs,
  }),
  z.object({
    name: z.literal('sequence.transition'),
    id: idSchema,
    arguments: sequenceTransitionArgs,
  }),
]);

export type Action = z.infer<typeof ActionSchema>;

// ---------------------------------------------------------------------------
// Batch
// ---------------------------------------------------------------------------

export const BatchSchema = z
  .object({
    version: z.literal(1),
    id: idSchema,
    expectedRevision: z.number().int().nonnegative().safe(),
    origin: z.string().min(1).max(200),
    actions: z.array(ActionSchema).min(1).max(1000),
  })
  .strict();

export type Batch = z.infer<typeof BatchSchema>;

// ---------------------------------------------------------------------------
// HostIntent (external requests, separate from reversible project edits)
// ---------------------------------------------------------------------------

export const HostIntentSchema = z.discriminatedUnion('name', [
  // Selection
  z.object({
    name: z.literal('selection.select'),
    id: idSchema,
    arguments: z.object({ target: z.string().min(1) }),
  }),
  z.object({
    name: z.literal('selection.deselect'),
    id: idSchema,
    arguments: z.object({ target: z.string().min(1).optional() }),
  }),
  // Project
  z.object({
    name: z.literal('project.open'),
    id: idSchema,
    arguments: z.object({ projectId: z.string().min(1) }),
  }),
  // Transport
  z.object({
    name: z.literal('transport.play'),
    id: idSchema,
    arguments: z.object({ sequenceId: idSchema }),
  }),
  z.object({
    name: z.literal('transport.pause'),
    id: idSchema,
    arguments: z.object({ sequenceId: idSchema }),
  }),
  z.object({
    name: z.literal('transport.seek'),
    id: idSchema,
    arguments: z.object({ sequenceId: idSchema, timelineUs: usSchema }),
  }),
  // Record
  z.object({
    name: z.literal('record.start'),
    id: idSchema,
    arguments: z.object({ trackId: idSchema }),
  }),
  z.object({
    name: z.literal('record.stop'),
    id: idSchema,
    arguments: z.object({}),
  }),
  // Import / export
  z.object({
    name: z.literal('import.media'),
    id: idSchema,
    arguments: z.object({ file: z.string().min(1), sequenceId: idSchema.optional() }),
  }),
  z.object({
    name: z.literal('export.start'),
    id: idSchema,
    arguments: z.object({ sequenceId: idSchema, output: z.string().min(1) }),
  }),
  // Analysis / save / preset / backup / undo-redo / playback / provider / external
  z.object({
    name: z.literal('analysis.run'),
    id: idSchema,
    arguments: z.object({ kind: z.string().min(1), payload: z.unknown() }),
  }),
  z.object({
    name: z.literal('save.project'),
    id: idSchema,
    arguments: z.object({ projectId: idSchema }),
  }),
  z.object({
    name: z.literal('preset.apply'),
    id: idSchema,
    arguments: z.object({ presetId: z.string().min(1), target: z.string().min(1) }),
  }),
  z.object({
    name: z.literal('backup.create'),
    id: idSchema,
    arguments: z.object({ projectId: idSchema }),
  }),
  z.object({
    name: z.literal('undo'),
    id: idSchema,
    arguments: z.object({}),
  }),
  z.object({
    name: z.literal('redo'),
    id: idSchema,
    arguments: z.object({}),
  }),
  z.object({
    name: z.literal('playback.seek'),
    id: idSchema,
    arguments: z.object({ sequenceId: idSchema, timelineUs: usSchema }),
  }),
  z.object({
    name: z.literal('provider.setup'),
    id: idSchema,
    arguments: z.object({ provider: z.string().min(1), config: z.unknown() }),
  }),
  z.object({
    name: z.literal('external.job'),
    id: idSchema,
    arguments: z.object({ job: z.string().min(1), params: z.unknown() }),
  }),
]);

export type HostIntent = z.infer<typeof HostIntentSchema>;

// ---------------------------------------------------------------------------
// Wire conversion (seconds at the adapter boundary -> Us internally)
// ---------------------------------------------------------------------------

/** Convert adapter seconds to integer microseconds. Host-owned conversion. */
export function secondsToUs(seconds: number): Us {
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new Error(`CutIDE: invalid seconds ${String(seconds)}; must be a non-negative finite number`);
  }
  return us(Math.round(seconds * 1_000_000));
}

/** Map the AI-adapter wire example to internal ripple.deleteRange arguments. */
export function wireRippleDeleteRange(args: { startSec: number; endSec: number }) {
  return {
    sequenceId: '' as string, // bound by the host from confirmed context
    startUs: secondsToUs(args.startSec),
    endUs: secondsToUs(args.endSec),
  } as const;
}

// ---------------------------------------------------------------------------
// Backward-output-reference validation
// ---------------------------------------------------------------------------

function collectOutputRefs(value: unknown, out: { actionId: string; output: string }[]): void {
  if (value === null || typeof value !== 'object') {
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectOutputRefs(item, out);
    }
    return;
  }
  const obj = value as Record<string, unknown>;
  if (
    obj.__outputRef === true &&
    typeof obj.actionId === 'string' &&
    typeof obj.output === 'string'
  ) {
    out.push({ actionId: obj.actionId, output: obj.output });
  }
  for (const key of Object.keys(obj)) {
    collectOutputRefs(obj[key], out);
  }
}

/** Validate that every output reference points only at earlier actions. */
function assertBackwardRefs(arguments_: unknown, seenIds: Set<string>): void {
  const refs: { actionId: string; output: string }[] = [];
  collectOutputRefs(arguments_, refs);
  for (const ref of refs) {
    if (!seenIds.has(ref.actionId)) {
      throw error(
        'conflict',
        `forward reference: action "${ref.actionId}" output "${ref.output}" is not produced by any earlier action`
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Batch validation
// ---------------------------------------------------------------------------

export function validateBatch(input: unknown): Batch {
  const batch = BatchSchema.parse(input);

  if (hasPrototypeKey(batch)) {
    throw error('validation', 'batch contains reserved prototype keys');
  }

  const seenIds = new Set<string>();
  for (const action of batch.actions) {
    assertBackwardRefs(action.arguments, seenIds);
    if (seenIds.has(action.id)) {
      throw error('conflict', `duplicate action id "${action.id}"`);
    }
    seenIds.add(action.id);
  }

  return batch;
}

export function isDomainError(value: unknown): value is DomainError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as DomainError).kind === 'string' &&
    typeof (value as DomainError).message === 'string'
  );
}
