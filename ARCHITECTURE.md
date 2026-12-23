# CutIDE — Architecture blueprint

This document records the module dependency direction, ownership, path index,
universal invariants and failure taxonomy derived from prompts.md
("Operating contract" and "Domain and timing"). It is the single source of
truth for the model layer; every later prompt must not contradict it.

## Dependency direction

UI and host adapters → typed intents → pure command and scene functions →
model/time. External media, audio, rendering, disk, network and recording
services implement narrow ports at the edges. App composes owners and disposes
them on project change. React is kept a subscriber only; App wiring stays small
and reads only its relevant region.

Layer order (no reverse dependencies):

1. `src/time.ts` — pure time/rational domain (no imports from app code).
2. `src/model.ts` — versioned serializable project model + validation (imports
   only `zod` and `./time`).
3. `src/commands.ts` — discriminated Action union, Batch envelope, HostIntent
   contract, wire conversion (seconds → Us).
4. Adapters / services (future) — media, audio, rendering, disk, network,
   recording ports behind narrow interfaces.
5. `src/main.tsx` / `src/App.tsx` — React subscriber, composes owners.

## Ownership

- A single model owner holds the current `Project` and its monotonically
  increasing `revision`. Commands return a new project + revision; the owner
  commits once. Revision invalidates stale requests even after undo.
- Selection, playhead, transient drafts, jobs and credentials are stored
  separately from project JSON.
- Paths, binary payloads, GPU resources, DOM objects, credentials and live
  handles are kept outside project JSON.

## Path index

| File | Responsibility |
|---|---|
| `ARCHITECTURE.md` | This blueprint: dependency direction, ownership, invariants, failure taxonomy |
| `src/time.ts` | `Us`, `Rate`, `parseTime`, `formatTime`, `frameUs`, `sourceAt` |
| `src/model.ts` | `ProjectSchema`, `Project`, `validateProject`, `emptyProject` |
| `src/main.tsx` | `mountEditor(root)`, React boot, error boundary |
| `src/App.tsx` | Workbench shell React component |
| `src/styles.css` | Tailwind import + theme tokens + layout |

## Universal invariants

- Times are safe integer microseconds (`Us`) in half-open `[start, end)`
  intervals. Seconds exist at adapters only; no floating-point time in state.
- `Rate` is a positive rational normalized as numerator/denominator; both >
  0, reduced by gcd.
- Absolute frame `n` derives from `round(n × 1000000 × denominator /
  numerator)` using wide integer intermediates, round nearest with ties toward
  positive infinity. Never repeatedly add rounded frame lengths.
- Non-overlap preserved within each lane (same track position tie order:
  track position, clip start, id).
- Link groups synchronize moves, trims, speed and ripple by default; explicit
  unlink or compatible scope allowed; locked affected material blocks the
  entire operation.
- Sequences are independent: a result cannot reference another sequence
  cyclically; no clip references a sequence.
- Revision lives outside snapshots; monotonically increasing.
- Stills own virtual source intervals; assets store validated technical
  metadata, opaque vault reference and generation.
- Mix gain range 0–3; speed range 1/4–4; opacity 0–1; all ranges validated
  with explicit defaults (no magic sentinels).
- Transitions only on compatible adjacent layers; validated adjacency, usable
  handles, zero-effect identity.

## Failure taxonomy

| Kind | Meaning | HTTP/UX equivalent |
|---|---|---|
| `validation` | Project or edit fails schema/semantic validation | readable recovery screen, no state change |
| `notFound` | Referenced id (asset, sequence, track, clip, stream) missing | recovery message, id reported by kind |
| `conflict` | Overlap, duplicate id, link-topology violation, locked material | blocked operation, reason named |
| `unavailable` | Port/service cannot satisfy (codec, storage, GPU, mic, picker) | precise recovery path, degraded-but-truthful |
| `staleRevision` | Request targets an older revision than current | rejected, caller must rebase |
| `encoding` | Encoder/decoder configuration incompatible | precise codec/path message |

Error details never contain media payloads, credentials, voice, private prompts
or raw keys.
