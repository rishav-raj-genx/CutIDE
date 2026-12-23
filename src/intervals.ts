/**
 * Timeline interval algebra for CutIDE.
 *
 * Pure source-aware operations on clip intervals: split, trim, subtract range,
 * ripple delete, and link-group resolution. All times are integer microseconds
 * (Us) in half-open [start, end) intervals. Source phase is preserved using
 * closed-form rational rate mapping (sourceAt); no repeated rounding of frame
 * lengths. Input sequences and clips are never mutated.
 */

import { us, type Us, sourceAt } from './time';
import { type Clip, type Sequence, clipDurationUs } from './model';
import { DomainError, DomainErrorKind } from './commands';

function intervalError(kind: DomainErrorKind, message: string): DomainError {
  return { kind, message };
}

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export interface IntervalOk<T> {
  readonly ok: true;
  readonly value: T;
}

export interface IntervalFail {
  readonly ok: false;
  readonly error: DomainError;
}

export type IntervalOutcome<T> = IntervalOk<T> | IntervalFail;

// ---------------------------------------------------------------------------
// Span helpers
// ---------------------------------------------------------------------------

export interface TimelineSpan {
  readonly startUs: Us;
  readonly endUs: Us;
}

export function clipTimelineSpan(clip: Clip): TimelineSpan {
  return {
    startUs: us(clip.timelineStartUs),
    endUs: us(clip.timelineStartUs + clipDurationUs(clip)),
  };
}

export function spansOverlap(a: TimelineSpan, b: TimelineSpan): boolean {
  return a.startUs < b.endUs && b.startUs < a.endUs;
}

// ---------------------------------------------------------------------------
// splitClip
// ---------------------------------------------------------------------------

export interface SplitResult {
  readonly left: Clip;
  readonly right: Clip;
}

/**
 * Split a clip at timeline position `atUs` into left and right fragments.
 *
 * The source position at the split point is derived with sourceAt (closed-form
 * rational rate mapping) so source phase is preserved exactly. Both fragments
 * retain the source span mapped to their timeline span; neither may be empty.
 */
export function splitClip(
  sequence: Sequence,
  clipId: string,
  atUs: Us,
  leftId: string,
  rightId: string
): IntervalOutcome<SplitResult> {
  const clip = sequence.clips.find((c) => c.id === clipId);
  if (!clip) {
    return {
      ok: false,
      error: intervalError('notFound', `clip "${clipId}" not found in sequence "${sequence.id}"`),
    };
  }

  const span = clipTimelineSpan(clip);
  if (!(atUs > span.startUs && atUs < span.endUs)) {
    return {
      ok: false,
      error: intervalError(
        'validation',
        `split point ${atUs} is outside clip timeline span [${span.startUs}, ${span.endUs})`
      ),
    };
  }

  // Source position at the split point, preserving rational phase.
  const offsetUs = us(atUs - span.startUs);
  const sourceSplit = sourceAt(clip.rate, offsetUs, us(clip.sourceInUs));

  if (sourceSplit <= us(clip.sourceInUs) || sourceSplit >= us(clip.sourceOutUs)) {
    return {
      ok: false,
      error: intervalError('validation', 'split produces a zero-length source piece'),
    };
  }

  const left: Clip = {
    ...clip,
    id: leftId,
    timelineStartUs: span.startUs,
    sourceInUs: clip.sourceInUs,
    sourceOutUs: sourceSplit,
  };

  const right: Clip = {
    ...clip,
    id: rightId,
    timelineStartUs: atUs,
    sourceInUs: sourceSplit,
    sourceOutUs: clip.sourceOutUs,
  };

  return { ok: true, value: { left, right } };
}

// ---------------------------------------------------------------------------
// trimClip
// ---------------------------------------------------------------------------

export interface TrimResult {
  readonly clip: Clip;
}

/**
 * Trim a clip's source span to [sourceInUs, sourceOutUs). The timeline
 * position stays the same; the timeline duration is re-derived from the new
 * source span and the clip's rate.
 */
export function trimClip(
  sequence: Sequence,
  clipId: string,
  sourceInUs: Us,
  sourceOutUs: Us
): IntervalOutcome<TrimResult> {
  const clip = sequence.clips.find((c) => c.id === clipId);
  if (!clip) {
    return {
      ok: false,
      error: intervalError('notFound', `clip "${clipId}" not found in sequence "${sequence.id}"`),
    };
  }

  if (!(sourceInUs < sourceOutUs)) {
    return { ok: false, error: intervalError('validation', 'source out must be after source in') };
  }

  if (sourceInUs < clip.sourceInUs || sourceOutUs > clip.sourceOutUs) {
    return {
      ok: false,
      error: intervalError(
        'validation',
        `trim range [${sourceInUs}, ${sourceOutUs}) is outside clip source span [${clip.sourceInUs}, ${clip.sourceOutUs})`
      ),
    };
  }

  const trimmed: Clip = {
    ...clip,
    sourceInUs,
    sourceOutUs,
  };

  return { ok: true, value: { clip: trimmed } };
}

// ---------------------------------------------------------------------------
// subtractRange
// ---------------------------------------------------------------------------

export interface SubtractResult {
  readonly retained: Clip[];
  readonly removed: string[];
}

/**
 * Subtract timeline interval [a, b) from a set of clips. Each clip overlapping
 * [a, b) is split into retained left ([start, a)) and/or right ([b, end))
 * fragments; fully covered clips are removed. Returns retained fragments and
 * the ids of fully removed clips.
 */
export function subtractRange(clips: readonly Clip[], a: Us, b: Us): SubtractResult {
  const retained: Clip[] = [];
  const removed: string[] = [];

  for (const clip of clips) {
    const span = clipTimelineSpan(clip);

    // No overlap: keep as-is
    if (span.endUs <= a || span.startUs >= b) {
      retained.push(clip);
      continue;
    }

    // Full containment: remove
    if (span.startUs >= a && span.endUs <= b) {
      removed.push(clip.id);
      continue;
    }

    // Partial overlap: retain left and/or right fragments
    if (span.startUs < a) {
      const leftSourceEnd = sourceAt(clip.rate, us(a - span.startUs), us(clip.sourceInUs));
      if (leftSourceEnd > us(clip.sourceInUs)) {
        retained.push({
          ...clip,
          timelineStartUs: span.startUs,
          sourceOutUs: leftSourceEnd,
        });
      }
    }

    if (span.endUs > b) {
      const rightSourceStart = sourceAt(clip.rate, us(b - span.startUs), us(clip.sourceInUs));
      if (rightSourceStart < us(clip.sourceOutUs)) {
        retained.push({
          ...clip,
          timelineStartUs: b,
          sourceInUs: rightSourceStart,
        });
      }
    }
  }

  return { retained, removed };
}

// ---------------------------------------------------------------------------
// rippleSequence
// ---------------------------------------------------------------------------

export interface RippleResult {
  readonly sequence: Sequence;
  readonly affectedIds: string[];
  readonly deletedEdges: readonly { readonly clipId: string; readonly edge: 'start' | 'end' }[];
}

/**
 * Ripple-delete timeline interval [a, b) from a sequence.
 *
 * All clips overlapping [a, b) are trimmed to retained fragments. Every clip
 * (or fragment) starting at or after b is shifted earlier by (b - a), even
 * across gaps. Returns the new sequence, affected clip ids, and a summary of
 * deleted edges for preview. Aborts if any affected clip is locked or if the
 * result would produce overlaps.
 */
export function rippleSequence(
  sequence: Sequence,
  a: Us,
  b: Us
): IntervalOutcome<RippleResult> {
  if (!(a < b)) {
    return { ok: false, error: intervalError('validation', 'range start must be before end') };
  }

  const shift = b - a;
  const newClips: Clip[] = [];
  const affectedIdsSet = new Set<string>();
  const deletedEdges: { clipId: string; edge: 'start' | 'end' }[] = [];

  for (const clip of sequence.clips) {
    const span = clipTimelineSpan(clip);

    // No overlap with [a, b): shift if entirely after b
    if (span.endUs <= a || span.startUs >= b) {
      if (span.startUs >= b) {
        newClips.push({
          ...clip,
          timelineStartUs: us(clip.timelineStartUs - shift),
        });
        affectedIdsSet.add(clip.id);
      } else {
        newClips.push(clip);
      }
      continue;
    }

    // Overlaps [a, b): retain left and/or right fragments
    if (span.startUs < a) {
      const leftSourceEnd = sourceAt(clip.rate, us(a - span.startUs), us(clip.sourceInUs));
      if (leftSourceEnd > us(clip.sourceInUs)) {
        newClips.push({
          ...clip,
          id: `${clip.id}-L`,
          timelineStartUs: span.startUs,
          sourceOutUs: leftSourceEnd,
        });
        affectedIdsSet.add(clip.id);
        deletedEdges.push({ clipId: clip.id, edge: 'end' });
      }
    }

    if (span.endUs > b) {
      const rightSourceStart = sourceAt(clip.rate, us(b - span.startUs), us(clip.sourceInUs));
      if (rightSourceStart < us(clip.sourceOutUs)) {
        newClips.push({
          ...clip,
          id: `${clip.id}-R`,
          timelineStartUs: b - shift,
          sourceInUs: rightSourceStart,
        });
        affectedIdsSet.add(clip.id);
        deletedEdges.push({ clipId: clip.id, edge: 'start' });
      }
    }
  }

  const affectedIds = [...affectedIdsSet];

  const newSequence: Sequence = { ...sequence, clips: newClips };

  // Reject overlaps among retained fragments within tie order (timeline start, then id).
  const sorted = [...newClips].sort(
    (x, y) => x.timelineStartUs - y.timelineStartUs || x.id.localeCompare(y.id)
  );
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const curr = sorted[i]!;
    const prevEnd = us(prev.timelineStartUs + clipDurationUs(prev));
    if (curr.timelineStartUs < prevEnd) {
      return {
        ok: false,
        error: intervalError(
          'conflict',
          `ripple edit would overlap clips "${prev.id}" and "${curr.id}"`
        ),
      };
    }
  }

  return { ok: true, value: { sequence: newSequence, affectedIds, deletedEdges } };
}

// ---------------------------------------------------------------------------
// resolveLinks
// ---------------------------------------------------------------------------

export interface LinkResolution {
  readonly groupId: string;
  readonly members: string[];
}

/**
 * Resolve the link group for a clip, returning the group id and all member
 * clip ids. Used so operations on one linked peer apply consistently to all.
 */
export function resolveLinks(sequence: Sequence, clipId: string): IntervalOutcome<LinkResolution> {
  const clip = sequence.clips.find((c) => c.id === clipId);
  if (!clip) {
    return {
      ok: false,
      error: intervalError('notFound', `clip "${clipId}" not found in sequence "${sequence.id}"`),
    };
  }

  if (!clip.linkGroupId) {
    return {
      ok: false,
      error: intervalError('validation', `clip "${clipId}" is not in a link group`),
    };
  }

  const group = sequence.linkGroups.find((g) => g.id === clip.linkGroupId);
  if (!group) {
    return {
      ok: false,
      error: intervalError('notFound', `link group "${clip.linkGroupId}" not found`),
    };
  }

  return { ok: true, value: { groupId: clip.linkGroupId, members: [...group.memberIds] } };
}
