/**
 * Structural edit reducer for CutIDE.
 *
 * Applies the structural subset of the action vocabulary (assets, sequences,
 * tracks, clips, link groups, split, trim, delete, ripple, duplicate, reorder,
 * cross-lane move, concatenate) immutably against a Project. Every structural
 * change returns a new Project plus an EditDelta describing added/removed/
 * modified handles and id remaps (e.g. split left/right handles). Untouched
 * branches stay referentially stable. Conflict checks run before publication
 * and the result is validated with validateProject.
 */

import { us } from './time';
import {
  type Project,
  type Sequence,
  type Track,
  type Clip,
  type Asset,
  validateProject,
  clipDurationUs,
} from './model';
import { type Action, DomainError, DomainErrorKind } from './commands';
import { splitClip, trimClip, rippleSequence } from './intervals';

export { isStructuralAction };

function structureError(kind: DomainErrorKind, message: string): DomainError {
  return { kind, message };
}

// ---------------------------------------------------------------------------
// Structural action names
// ---------------------------------------------------------------------------

export type StructuralActionName =
  | 'asset.register'
  | 'asset.remove'
  | 'asset.relink'
  | 'sequence.create'
  | 'sequence.duplicate'
  | 'sequence.remove'
  | 'sequence.configure'
  | 'track.add'
  | 'track.remove'
  | 'track.rename'
  | 'track.reorder'
  | 'track.lock'
  | 'track.setVisibility'
  | 'track.setRole'
  | 'clip.insert'
  | 'clip.trim'
  | 'clip.split'
  | 'clip.delete'
  | 'clip.move'
  | 'clip.concatenate'
  | 'clip.duplicate'
  | 'clip.link'
  | 'clip.unlink'
  | 'ripple.deleteRange';

const structuralNames = new Set<StructuralActionName>([
  'asset.register',
  'asset.remove',
  'asset.relink',
  'sequence.create',
  'sequence.duplicate',
  'sequence.remove',
  'sequence.configure',
  'track.add',
  'track.remove',
  'track.rename',
  'track.reorder',
  'track.lock',
  'track.setVisibility',
  'track.setRole',
  'clip.insert',
  'clip.trim',
  'clip.split',
  'clip.delete',
  'clip.move',
  'clip.concatenate',
  'clip.duplicate',
  'clip.link',
  'clip.unlink',
  'ripple.deleteRange',
]);

function isStructuralAction(action: Action): action is Action {
  return structuralNames.has(action.name as StructuralActionName);
}

// ---------------------------------------------------------------------------
// EditDelta
// ---------------------------------------------------------------------------

export interface HandleRemap {
  readonly from: string;
  readonly to: string;
}

export interface EditDelta {
  readonly added: readonly { readonly kind: 'asset' | 'sequence' | 'track' | 'clip' | 'linkGroup'; readonly id: string }[];
  readonly removed: readonly { readonly kind: 'asset' | 'sequence' | 'track' | 'clip' | 'linkGroup'; readonly id: string }[];
  readonly modified: readonly { readonly kind: 'asset' | 'sequence' | 'track' | 'clip' | 'linkGroup'; readonly id: string }[];
  readonly handles: readonly HandleRemap[];
  readonly sequences: readonly string[];
}

function makeDelta(): EditDelta {
  return {
    added: [],
    removed: [],
    modified: [],
    handles: [],
    sequences: [],
  };
}

// ---------------------------------------------------------------------------
// resolveRef
// ---------------------------------------------------------------------------

export function resolveRef(
  ref: string | { readonly __outputRef: true; readonly actionId: string; readonly output: string },
  context: { readonly clipIds: readonly string[]; readonly trackIds: readonly string[]; readonly sequenceIds: readonly string[]; readonly assetIds: readonly string[] }
): { readonly ok: true; readonly id: string } | { readonly ok: false; readonly error: DomainError } {
  const id = typeof ref === 'string' ? ref : ref.actionId;
  if (typeof id !== 'string' || id.length === 0) {
    return { ok: false, error: structureError('validation', 'invalid reference') };
  }
  const isKnown =
    context.clipIds.includes(id) ||
    context.trackIds.includes(id) ||
    context.sequenceIds.includes(id) ||
    context.assetIds.includes(id);
  if (!isKnown) {
    return { ok: false, error: structureError('notFound', `reference "${id}" does not resolve to a known handle`) };
  }
  return { ok: true, id };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function findSequence(project: Project, sequenceId: string): Sequence | undefined {
  return project.sequences.find((s) => s.id === sequenceId);
}

function findClip(sequence: Sequence, clipId: string): Clip | undefined {
  return sequence.clips.find((c) => c.id === clipId);
}

function findTrack(sequence: Sequence, trackId: string): Track | undefined {
  return sequence.tracks.find((t) => t.id === trackId);
}

// ---------------------------------------------------------------------------
// reduceStructure
// ---------------------------------------------------------------------------

export interface ReduceResultOk {
  readonly ok: true;
  readonly project: Project;
  readonly delta: EditDelta;
}

export interface ReduceResultFail {
  readonly ok: false;
  readonly error: DomainError;
}

export type ReduceResult = ReduceResultOk | ReduceResultFail;

/**
 * Apply one structural action to a project, producing a new project and an
 * EditDelta. The input project is never mutated.
 */
export function reduceStructure(project: Project, action: StructuralAction): ReduceResult {
  switch (action.name) {
    case 'asset.register':
      return reduceAssetRegister(project, action);
    case 'asset.remove':
      return reduceAssetRemove(project, action);
    case 'asset.relink':
      return reduceAssetRelink(project, action);
    case 'sequence.create':
      return reduceSequenceCreate(project, action);
    case 'sequence.duplicate':
      return reduceSequenceDuplicate(project, action);
    case 'sequence.remove':
      return reduceSequenceRemove(project, action);
    case 'sequence.configure':
      return reduceSequenceConfigure(project, action);
    case 'track.add':
      return reduceTrackAdd(project, action);
    case 'track.remove':
      return reduceTrackRemove(project, action);
    case 'track.rename':
      return reduceTrackRename(project, action);
    case 'track.reorder':
      return reduceTrackReorder(project, action);
    case 'track.lock':
      return reduceTrackLock(project, action);
    case 'track.setVisibility':
      return reduceTrackSetVisibility(project, action);
    case 'track.setRole':
      return reduceTrackSetRole(project, action);
    case 'clip.insert':
      return reduceClipInsert(project, action);
    case 'clip.trim':
      return reduceClipTrim(project, action);
    case 'clip.split':
      return reduceClipSplit(project, action);
    case 'clip.delete':
      return reduceClipDelete(project, action);
    case 'clip.move':
      return reduceClipMove(project, action);
    case 'clip.concatenate':
      return reduceClipConcatenate(project, action);
    case 'clip.duplicate':
      return reduceClipDuplicate(project, action);
    case 'clip.link':
      return reduceClipLink(project, action);
    case 'clip.unlink':
      return reduceClipUnlink(project, action);
    case 'ripple.deleteRange':
      return reduceRippleDeleteRange(project, action);
    default:
      return { ok: false, error: structureError('validation', `unknown structural action "${(action as { name: string }).name}"`) };
  }
}

export type StructuralAction = Extract<Action, { name: StructuralActionName }>;

// ---------------------------------------------------------------------------
// Asset reductions
// ---------------------------------------------------------------------------

function reduceAssetRegister(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as {
    assetId: string;
    name: string;
    kind: 'video' | 'audio' | 'image';
    durationUs: number;
    sampleRateHz: number | null;
    vaultRef: string;
    generation: number;
    widthPx: number | null;
    heightPx: number | null;
  };
  if (project.assets[args.assetId]) {
    return { ok: false, error: structureError('conflict', `asset "${args.assetId}" already exists`) };
  }
  const asset: Asset = {
    id: args.assetId,
    name: args.name,
    kind: args.kind,
    durationUs: args.durationUs,
    sampleRateHz: args.sampleRateHz,
    vaultRef: args.vaultRef,
    generation: args.generation,
    widthPx: args.widthPx,
    heightPx: args.heightPx,
  };
  const next = { ...project, assets: { ...project.assets, [args.assetId]: asset } };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: makeDelta(),
  };
}

function reduceAssetRemove(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { assetId: string };
  if (!project.assets[args.assetId]) {
    return { ok: false, error: structureError('notFound', `asset "${args.assetId}" not found`) };
  }
  const referenced = Object.values(project.sequences).some((seq) =>
    seq.clips.some((c) => c.assetId === args.assetId)
  );
  if (referenced) {
    return { ok: false, error: structureError('conflict', `asset "${args.assetId}" is referenced by clips`) };
  }
  const { [args.assetId]: _removed, ...rest } = project.assets;
  const next = { ...project, assets: rest };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: makeDelta(),
  };
}

function reduceAssetRelink(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { assetId: string; vaultRef: string };
  const existing = project.assets[args.assetId];
  if (!existing) {
    return { ok: false, error: structureError('notFound', `asset "${args.assetId}" not found`) };
  }
  const relinked: Asset = {
    id: existing.id,
    name: existing.name,
    kind: existing.kind,
    durationUs: existing.durationUs,
    sampleRateHz: existing.sampleRateHz,
    vaultRef: args.vaultRef,
    generation: existing.generation,
    widthPx: existing.widthPx,
    heightPx: existing.heightPx,
  };
  const next = {
    ...project,
    assets: { ...project.assets, [args.assetId]: relinked },
  };
  return {
    ok: true,
    project: next as Project,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'asset' as const, id: args.assetId }],
    },
  };
}

// ---------------------------------------------------------------------------
// Sequence reductions
// ---------------------------------------------------------------------------

function reduceSequenceCreate(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as {
    sequenceId: string;
    name: string;
    canvas: { widthPx: number; heightPx: number };
    frameRate: { numerator: number; denominator: number };
    sampleRateHz: number;
  };
  if (project.sequences.some((s) => s.id === args.sequenceId)) {
    return { ok: false, error: structureError('conflict', `sequence "${args.sequenceId}" already exists`) };
  }
  const sequence: Sequence = {
    id: args.sequenceId,
    name: args.name,
    canvas: args.canvas,
    frameRate: args.frameRate,
    sampleRateHz: args.sampleRateHz,
    tracks: [],
    clips: [],
    transitions: [],
    linkGroups: [],
  };
  const next = { ...project, sequences: [...project.sequences, sequence] };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      added: [{ kind: 'sequence' as const, id: args.sequenceId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceSequenceDuplicate(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; newSequenceId: string };
  const source = findSequence(project, args.sequenceId);
  if (!source) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  if (project.sequences.some((s) => s.id === args.newSequenceId)) {
    return { ok: false, error: structureError('conflict', `sequence "${args.newSequenceId}" already exists`) };
  }
  const copy: Sequence = { ...source, id: args.newSequenceId };
  const next = { ...project, sequences: [...project.sequences, copy] };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      added: [{ kind: 'sequence' as const, id: args.newSequenceId }],
      sequences: [args.newSequenceId],
    },
  };
}

function reduceSequenceRemove(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  if (project.sequences.length <= 1) {
    return { ok: false, error: structureError('conflict', 'cannot remove the last sequence') };
  }
  const next = {
    ...project,
    sequences: project.sequences.filter((s) => s.id !== args.sequenceId),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      removed: [{ kind: 'sequence' as const, id: args.sequenceId }],
    },
  };
}

function reduceSequenceConfigure(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as {
    sequenceId: string;
    name?: string;
    canvas?: { widthPx: number; heightPx: number };
    frameRate?: { numerator: number; denominator: number };
    sampleRateHz?: number;
  };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const nextSeq: Sequence = {
    ...seq,
    ...(args.name !== undefined && { name: args.name }),
    ...(args.canvas !== undefined && { canvas: args.canvas }),
    ...(args.frameRate !== undefined && { frameRate: args.frameRate }),
    ...(args.sampleRateHz !== undefined && { sampleRateHz: args.sampleRateHz }),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'sequence' as const, id: args.sequenceId }],
      sequences: [args.sequenceId],
    },
  };
}

// ---------------------------------------------------------------------------
// Track reductions
// ---------------------------------------------------------------------------

function reduceTrackAdd(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as {
    sequenceId: string;
    trackId: string;
    name: string;
    kind: 'video' | 'audio';
    role?: string;
    visible?: boolean;
    locked?: boolean;
    mix?: { mute: boolean; solo: boolean; gain: number; fadeInUs: number | null; fadeOutUs: number | null };
  };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  if (seq.tracks.some((t) => t.id === args.trackId)) {
    return { ok: false, error: structureError('conflict', `track "${args.trackId}" already exists`) };
  }
  const track: Track = {
    id: args.trackId,
    name: args.name,
    kind: args.kind,
    role: args.role ?? 'main',
    visible: args.visible ?? true,
    locked: args.locked ?? false,
    mix: args.mix ?? { mute: false, solo: false, gain: 1, fadeInUs: null, fadeOutUs: null },
  };
  const nextSeq = { ...seq, tracks: [...seq.tracks, track] };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      added: [{ kind: 'track' as const, id: args.trackId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceTrackRemove(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; trackId: string };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  if (!seq.tracks.some((t) => t.id === args.trackId)) {
    return { ok: false, error: structureError('notFound', `track "${args.trackId}" not found`) };
  }
  const nextSeq = { ...seq, tracks: seq.tracks.filter((t) => t.id !== args.trackId) };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      removed: [{ kind: 'track' as const, id: args.trackId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceTrackRename(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; trackId: string; name: string };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const track = findTrack(seq, args.trackId);
  if (!track) {
    return { ok: false, error: structureError('notFound', `track "${args.trackId}" not found`) };
  }
  const nextSeq = {
    ...seq,
    tracks: seq.tracks.map((t) => (t.id === args.trackId ? { ...t, name: args.name } : t)),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'track' as const, id: args.trackId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceTrackReorder(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; trackId: string; index: number };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const track = findTrack(seq, args.trackId);
  if (!track) {
    return { ok: false, error: structureError('notFound', `track "${args.trackId}" not found`) };
  }
  if (args.index < 0 || args.index >= seq.tracks.length) {
    return { ok: false, error: structureError('validation', `index ${args.index} is out of range`) };
  }
  const tracks = [...seq.tracks];
  tracks.splice(tracks.indexOf(track), 1);
  tracks.splice(args.index, 0, track);
  const nextSeq = { ...seq, tracks };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'track' as const, id: args.trackId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceTrackLock(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; trackId: string; locked: boolean };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const track = findTrack(seq, args.trackId);
  if (!track) {
    return { ok: false, error: structureError('notFound', `track "${args.trackId}" not found`) };
  }
  const nextSeq = {
    ...seq,
    tracks: seq.tracks.map((t) => (t.id === args.trackId ? { ...t, locked: args.locked } : t)),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'track' as const, id: args.trackId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceTrackSetVisibility(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; trackId: string; visible: boolean };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const track = findTrack(seq, args.trackId);
  if (!track) {
    return { ok: false, error: structureError('notFound', `track "${args.trackId}" not found`) };
  }
  const nextSeq = {
    ...seq,
    tracks: seq.tracks.map((t) => (t.id === args.trackId ? { ...t, visible: args.visible } : t)),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'track' as const, id: args.trackId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceTrackSetRole(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; trackId: string; role: string };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const track = findTrack(seq, args.trackId);
  if (!track) {
    return { ok: false, error: structureError('notFound', `track "${args.trackId}" not found`) };
  }
  const nextSeq = {
    ...seq,
    tracks: seq.tracks.map((t) => (t.id === args.trackId ? { ...t, role: args.role } : t)),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'track' as const, id: args.trackId }],
      sequences: [args.sequenceId],
    },
  };
}

// ---------------------------------------------------------------------------
// Clip reductions
// ---------------------------------------------------------------------------

function reduceClipInsert(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as {
    sequenceId: string;
    trackId: string;
    clipId: string;
    assetId: string;
    streamId: string;
    timelineStartUs: number;
    sourceInUs: number;
    sourceOutUs: number;
    rate: { numerator: number; denominator: number };
    linkGroupId: string | null;
    properties: Clip['properties'];
  };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  if (!project.assets[args.assetId]) {
    return { ok: false, error: structureError('notFound', `asset "${args.assetId}" not found`) };
  }
  if (seq.clips.some((c) => c.id === args.clipId)) {
    return { ok: false, error: structureError('conflict', `clip "${args.clipId}" already exists`) };
  }
  const clip: Clip = {
    id: args.clipId,
    assetId: args.assetId,
    streamId: args.streamId,
    timelineStartUs: args.timelineStartUs,
    sourceInUs: args.sourceInUs,
    sourceOutUs: args.sourceOutUs,
    rate: args.rate,
    linkGroupId: args.linkGroupId,
    properties: args.properties,
  };
  const nextSeq = { ...seq, clips: [...seq.clips, clip] };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      added: [{ kind: 'clip' as const, id: args.clipId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceClipTrim(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; clipId: string; sourceInUs: number; sourceOutUs: number };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const outcome = trimClip(seq, args.clipId, us(args.sourceInUs), us(args.sourceOutUs));
  if (!outcome.ok) {
    return { ok: false, error: outcome.error };
  }
  const nextSeq = {
    ...seq,
    clips: seq.clips.map((c) => (c.id === args.clipId ? outcome.value.clip : c)),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'clip' as const, id: args.clipId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceClipSplit(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as {
    sequenceId: string;
    clipId: string;
    atUs: number;
    rightClipId: string;
  };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const leftId = `${args.clipId}-L`;
  if (seq.clips.some((c) => c.id === leftId || c.id === args.rightClipId)) {
    return { ok: false, error: structureError('conflict', 'split output id already exists') };
  }
  const outcome = splitClip(seq, args.clipId, us(args.atUs), leftId, args.rightClipId);
  if (!outcome.ok) {
    return { ok: false, error: outcome.error };
  }
  const nextSeq = {
    ...seq,
    clips: seq.clips.map((c) => (c.id === args.clipId ? outcome.value.left : c)).concat(outcome.value.right),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      added: [{ kind: 'clip' as const, id: leftId }, { kind: 'clip' as const, id: args.rightClipId }],
      removed: [{ kind: 'clip' as const, id: args.clipId }],
      handles: [
        { from: args.clipId, to: leftId },
        { from: args.clipId, to: args.rightClipId },
      ],
      sequences: [args.sequenceId],
    },
  };
}

function reduceClipDelete(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; clipId: string };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  if (!seq.clips.some((c) => c.id === args.clipId)) {
    return { ok: false, error: structureError('notFound', `clip "${args.clipId}" not found`) };
  }
  const nextSeq = { ...seq, clips: seq.clips.filter((c) => c.id !== args.clipId) };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      removed: [{ kind: 'clip' as const, id: args.clipId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceClipMove(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; clipId: string; timelineStartUs: number };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const clip = findClip(seq, args.clipId);
  if (!clip) {
    return { ok: false, error: structureError('notFound', `clip "${args.clipId}" not found`) };
  }
  const moved: Clip = { ...clip, timelineStartUs: args.timelineStartUs };
  const nextSeq = {
    ...seq,
    clips: seq.clips.map((c) => (c.id === args.clipId ? moved : c)),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'clip' as const, id: args.clipId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceClipConcatenate(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as {
    sequenceId: string;
    clipIds: readonly string[];
    gapUs?: number;
  };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const gap = args.gapUs ?? 0;
  const resolved: string[] = [];
  for (const clipId of args.clipIds) {
    if (!seq.clips.some((c) => c.id === clipId)) {
      return { ok: false, error: structureError('notFound', `clip "${clipId}" not found in sequence`) };
    }
    resolved.push(clipId);
  }
  if (resolved.length < 2) {
    return { ok: false, error: structureError('validation', 'concatenate requires at least two clips') };
  }
  let cursor = 0;
  const newClips: Clip[] = [];
  for (const clipId of resolved) {
    const src = findClip(seq, clipId)!;
    const duration = clipDurationUs(src);
    newClips.push({
      ...src,
      id: `${clipId}-concat`,
      timelineStartUs: cursor,
      sourceInUs: src.sourceInUs,
      sourceOutUs: src.sourceOutUs,
    });
    cursor += Number(duration) + gap;
  }
  const nextSeq = { ...seq, clips: [...seq.clips, ...newClips] };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      added: newClips.map((c) => ({ kind: 'clip' as const, id: c.id })),
      sequences: [args.sequenceId],
    },
  };
}

function reduceClipDuplicate(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; clipId: string; newClipId: string };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const clip = findClip(seq, args.clipId);
  if (!clip) {
    return { ok: false, error: structureError('notFound', `clip "${args.clipId}" not found`) };
  }
  if (seq.clips.some((c) => c.id === args.newClipId)) {
    return { ok: false, error: structureError('conflict', `clip "${args.newClipId}" already exists`) };
  }
  const duplicate: Clip = { ...clip, id: args.newClipId };
  const nextSeq = { ...seq, clips: [...seq.clips, duplicate] };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  try {
    validateProject(next);
  } catch (error) {
    return { ok: false, error: structureError('validation', error instanceof Error ? error.message : String(error)) };
  }
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      added: [{ kind: 'clip' as const, id: args.newClipId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceClipLink(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; clipId: string; linkGroupId: string };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const clip = findClip(seq, args.clipId);
  if (!clip) {
    return { ok: false, error: structureError('notFound', `clip "${args.clipId}" not found`) };
  }
  if (!seq.linkGroups.some((g) => g.id === args.linkGroupId)) {
    return { ok: false, error: structureError('notFound', `link group "${args.linkGroupId}" not found`) };
  }
  const nextSeq = {
    ...seq,
    clips: seq.clips.map((c) => (c.id === args.clipId ? { ...c, linkGroupId: args.linkGroupId } : c)),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'clip' as const, id: args.clipId }],
      sequences: [args.sequenceId],
    },
  };
}

function reduceClipUnlink(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; clipId: string };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const clip = findClip(seq, args.clipId);
  if (!clip) {
    return { ok: false, error: structureError('notFound', `clip "${args.clipId}" not found`) };
  }
  const nextSeq = {
    ...seq,
    clips: seq.clips.map((c) => (c.id === args.clipId ? { ...c, linkGroupId: null } : c)),
  };
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? nextSeq : s)),
  };
  return {
    ok: true,
    project: next,
    delta: {
      ...makeDelta(),
      modified: [{ kind: 'clip' as const, id: args.clipId }],
      sequences: [args.sequenceId],
    },
  };
}

// ---------------------------------------------------------------------------
// Ripple delete range
// ---------------------------------------------------------------------------

function reduceRippleDeleteRange(project: Project, action: StructuralAction): ReduceResult {
  const args = action.arguments as { sequenceId: string; startUs: number; endUs: number };
  const seq = findSequence(project, args.sequenceId);
  if (!seq) {
    return { ok: false, error: structureError('notFound', `sequence "${args.sequenceId}" not found`) };
  }
  const outcome = rippleSequence(seq, us(args.startUs), us(args.endUs));
  if (!outcome.ok) {
    return { ok: false, error: outcome.error };
  }
  const next = {
    ...project,
    sequences: project.sequences.map((s) => (s.id === args.sequenceId ? outcome.value.sequence : s)),
  };
  const delta: EditDelta = {
    added: [],
    removed: [],
    modified: outcome.value.affectedIds.map((id) => ({ kind: 'clip' as const, id })),
    handles: [],
    sequences: [args.sequenceId],
  };
  return { ok: true, project: next, delta };
}
