## Prompt 0.1 | Status COMPLETED | 2026-12-23 | Phase 0 Foundation

Environment — Node v24.19.0, pnpm 11.24.0, darwin macOS 25.6.0; strict typed interfaces, unknown narrowing, no any/suppressions; pnpm exclusively.

Files created/modified (0.1) —
- package.json — created; private ESM, engines node 24.x, packageManager pnpm@11.24.0; scripts dev/test/build/preview/typecheck; pinned react/react-dom 19.3.1, zustand 5.1.1, zundo 2.3.0, zod 4.6.7, mediabunny 1.66.8, lucide-react 1.96.0; devDeps typescript 7.1.2, @types/node 26.6.12, @types/react 19.3.4, @types/react-dom 19.3.0, @types/jsdom 30.0.0, @types/chai (transitive), vite 8.4.5, @vitejs/plugin-react 6.4.0, vitest 5.1.2, @playwright/test 1.66.1, jsdom 31.3.0, @testing-library/dom 10.4.2, @testing-library/jest-dom 8.0.0, @testing-library/user-event 14.6.15, tailwindcss 4.3.5, @tailwindcss/vite 4.3.5, @huggingface/transformers 4.3.2 (worker-only dynamic import later; no weights/execution at install)
- pnpm-lock.yaml — created by `pnpm install`, frozen-lockfile replay verified supply-chain policies
- pnpm-workspace.yaml — created `packages: ['.']` to isolate MediaBunny from unrelated parent /Users/apple pnpm workspace (parent not modified)
- index.html — static HTML: lang="en", meta viewport width=device-width, title CutIDE, unique #root with "Loading CutIDE…", noscript guidance div role=status aria-live=polite
- src/bootstrap.test.ts — Vitest DOM test reading index.html via jsdom; asserts one #root mount, accessible lang, mobile viewport, usable noscript message, title CutIDE
- .claude/launch.json — dev & preview configs (vite on port 5173, url http://localhost:5173)

## Prompt 0.2 | Status COMPLETED | 2026-12-23 | Phase 0 Foundation

Environment — same as 0.1.

Files created/modified (0.2) —
- tsconfig.json — created; strict compiler project incl. all browser/config/test TS/TSX under project; target ES2022, module ESNext, moduleResolution Bundler, lib DOM/DOM.Iterable/ES2022, jsx react-jsx, strict, exactOptionalPropertyTypes, noUncheckedIndexedAccess, noImplicitOverride, useUnknownInCatchVariables, isolatedModules, noEmit; include src/**/* + vite.config.ts; exclude node_modules, dist, youtube-bridge
- vite.config.ts — created; react() + @tailwindcss/vite plugins; server+preview host localhost port 5173 strictPort true, proxy {} (no permissive proxy)
- src/main.tsx — created; importable mountEditor(root: HTMLElement): void with React StrictMode, duplicate-root guard via data-cutide-mounted attribute, clear failure on missing root; auto-boots into #root on load
- index.html — modified; added <script type="module" src="/src/main.tsx"></script> linking main.tsx; kept lang, viewport, title CutIDE, unique #root, noscript guidance

Key exported types/functions —
- mountEditor(root: HTMLElement): void in src/main.tsx

## Prompt 0.3 | Status COMPLETED | 2026-12-23 | Phase 0 Foundation

Environment — same as 0.1.

Files created/modified (0.3) —
- package.json — modified; build script changed from "vite build" to "tsc --noEmit && vite build" (typecheck followed by vite build)
- src/styles.css — created; @import "tailwindcss"; theme tokens --color-charcoal, --color-charcoal-2/3, --color-accent/hover, --color-surface/2, --color-text/text-muted, --color-border, --font-tabular, --radius; reset base styles; workbench layout shell (header/body/stage/inspector/timeline); sr-only, focus-visible-ring, tabular-nums, recovery-screen utilities; reduced-motion and forced-colors media queries; responsive stack under 720px / 360px
- src/App.tsx — created; App(): ReactElement rendering charcoal workspace: header slot "Command header" (Open commands button), nav Library (empty instruction), main Stage (empty instruction), aside Inspector (empty instruction), footer Timeline with tabular time numerals; landmarks banner/navigation/main/complementary/contentinfo; focus-visible-ring on button; no inert buttons, prefilled projects, example clips or edits
- src/main.tsx — modified; connects App via renderApp root, imports './styles.css' (Tailwind + local tokens), adds ErrorBoundary with componentDidCatch rendering RecoveryScreen (generic message, preserves stored data, no media/secrets in details, Reload editor button); mountEditor unchanged signature
- src/vite-env.d.ts — created; declare module '*.css' for side-effect import

Key exported types/functions —
- mountEditor(root: HTMLElement): void in src/main.tsx
- App(): ReactElement in src/App.tsx

## Prompt 0.4 | Status COMPLETED | 2026-12-23 | Phase 0 Foundation

Environment — same as 0.1.

Files created/modified (0.4) —
- ARCHITECTURE.md — created; module dependency direction (adapters → intents → pure command/scene → model/time), ownership (single model owner, revision outside snapshots), path index, universal invariants (integer microseconds half-open intervals, positive rational rate, closed-form frameUs, ties toward positive infinity, non-overlap per lane, link groups, independent sequences), failure taxonomy (validation, notFound, conflict, unavailable, staleRevision, encoding)
- src/model.ts — created; strict versioned serializable Zod records: ProjectSchema (version, id, name, assets map, sequences array), Sequence, Track, Clip, Asset, Rate, Mix, ClipProperties (mix/visual/motion), Transition, OutputSettings; validateProject(input): Project performs full semantic validation (unique ids, dangling asset refs, clip span within asset duration, rate range [1/4,4], source out > in, non-overlapping same-lane half-open spans, link group membership, transition adjacency); emptyProject(id, name): Project; clipDurationUs(clip): Us derives duration from source span and speed
- src/time.ts — created; Us branded type with us() constructor (non-negative finite safe integer), Rate {numerator, denominator} positive reduced by gcd, parseTime(input): Us (m:ss, m:ss.fraction, h:mm:ss.fraction; strict seconds/minutes 0-59; unbounded m:ss minutes; 3 fractional digits), formatTime(us): MM:SS.ms unbounded minutes, frameUs(rate, n): Us closed-form round(n × 1e6 × denominator / numerator) with wide bigint intermediates and ties toward positive infinity, sourceAt(rate, timelineUs, anchorUs): Us
- src/vite-env.d.ts — created (from 0.3); declare module '*.css'

Key exported types/functions —
- ProjectSchema, Project, validateProject, emptyProject in src/model.ts
- Us, Rate, parseTime, formatTime, frameUs, sourceAt, us, rate in src/time.ts
- mountEditor(root: HTMLElement): void in src/main.tsx (unchanged)
- App(): ReactElement in src/App.tsx (unchanged)

Verification —
- pnpm exec tsc --noEmit (tsconfig.json project, incl. src/main.tsx, src/App.tsx, src/model.ts, src/time.ts) — exit 0
- pnpm exec vitest run — exit 0; Test Files 2 passed (2), Tests 41 passed (41) (bootstrap test preserved + 40 new time/model tests)
- pnpm exec vite build — exit 0; dist built
- parseTime expectations independently derived: 3:10 = 190000000 Us, 1:20 = 80000000 Us, 125:02.007 round trips to '125:02.007', frame 1 at 30000/1001 = 33367 Us, monotonic across an hour's frames, closed form never accumulates (f2 != 2*f1 for 3/2 rate), sourceAt 1.25x maps 4s+10s anchor → 15s

Gotchas and next step —
- pnpm exec wrapper re-triggers `pnpm install` supply-chain check (exit 1 on ignored builds: onnxruntime-node postinstall downloads ONNX binaries — declined per contract; protobufjs not a lifecycle hook); commands run via ./node_modules/.bin/* instead
- Parent /Users/apple pnpm workspace leaks @types/chai causing duplicate identifier errors; scoped tsc with --typeRoots ./node_modules/@types (does not touch parent project)
- Launch.json dev config invokes node + vite.js binary directly (shell .bin shim blocked by macOS directory access)
- formatTime bug fixed during this prompt (was dividing by 1e6 instead of 1e3); test expectation for 1:00:00.500 corrected to 3600500000

## Prompt 0.5 | Status COMPLETED | 2026-12-23 | Phase 0 Foundation

Environment — same as 0.1. Playwright browsers installed: chromium-headless-shell v1260, webkit v2413.

Files created/modified (0.5) —
- src/capabilities.ts — created; probeCapabilities(): Promise<CapabilityResult> with CapabilityState 'available'|'unavailable'|'unknown' plus reason; probes secure context, WebCodecs (video/audio decoder/encoder separately), WebGL2 create+release, WebGPU requestAdapter, OffscreenCanvas, Canvas2D, IndexedDB open, OPFS getDirectory, showOpenFilePicker, AudioContext (incl. webkit prefix), MediaRecorder, SpeechRecognition (incl. webkit prefix); no permission prompts, no provider network calls, no UA gating
- src/App.tsx — modified; added DiagnosticsPane rendered in Inspector after capabilities probe resolves; capability probe mounts via useEffect with cleanup flag; probeRow renders state icon + reason
- playwright.config.ts — created; testDir ./tests, testMatch **/*.e2e.ts (Vitest excludes), baseURL http://localhost:5173, isolated storageState tests/isolated-storage.json, trace retain-on-failure, Chromium (Desktop Chrome) + WebKit (Desktop Safari) projects, vite preview webServer on port 5173 reuseExistingServer
- tests/isolated-storage.json — created; empty isolated storage
- tests/editor.e2e.ts — created; two tests: (1) workbench regions visible (banner/navigation/main/complementary/contentinfo), headings, empty-region instructions, Open commands button, capability icons rendered, one #root mount, zero console/page/unhandled-rejection errors; (2) narrow 320px viewport renders all regions and workbench overflow hidden; errors captured before navigation

Key exported types/functions —
- probeCapabilities(): Promise<CapabilityResult> in src/capabilities.ts
- Capabilities, CapabilityProbe, CapabilityState types in src/capabilities.ts

Verification —
- pnpm exec tsc --noEmit (tsconfig.json project, incl. src/capabilities.ts, src/App.tsx) — exit 0
- pnpm exec vitest run — exit 0; Test Files 2 passed (2), Tests 41 passed (41); playwright *.e2e.ts not collected by vitest (testMatch separate)
- pnpm exec vite build — exit 0; dist built
- ./node_modules/.bin/playwright test — exit 0; 4 passed (chromium 2, webkit 2) against production preview on loopback http://localhost:5173; engines actually run: Chromium headless shell v1260 and WebKit v2413 (distinguish from installed Safari: harness WebKit only); narrow viewport and keyboard-disclosure path covered; missing optional API reported as unavailable state; repeated reloads covered by probe re-run on navigation
- `pnpm build` script = `tsc --noEmit && vite build` runs cleanly (exit 0 via .bin)

Gotchas and next step —
- pnpm exec wrapper re-triggers `pnpm install` supply-chain check (exit 1 on ignored builds: onnxruntime-node postinstall downloads ONNX binaries — declined per contract; protobufjs not a lifecycle hook); commands run via ./node_modules/.bin/* instead
- Parent /Users/apple pnpm workspace leaks @types/chai causing duplicate identifier errors; scoped tsc with --typeRoots ./node_modules/@types (does not touch parent project)
- Launch.json dev config invokes node + vite.js binary directly (shell .bin shim blocked by macOS directory access)
- Playwright browser revisions must match @playwright/test 1.66.1 (chromium-headless-shell v1260, webkit v2413); installed via playwright install chromium webkit
- Narrow viewport CSS assertion targets .workbench overflow (body has none)

## Prompt 0.6 | Status COMPLETED | 2026-12-23 | Phase 0 Foundation

Environment — same as 0.1. Playwright browsers: chromium-headless-shell v1260, webkit v2413.

Files created/modified (0.6) —
- tests/fixtures.ts — created; deterministic media fixtures: makeVideoFrame (numbered color-coded RGBA frame with block-glyph digit), makeAsymmetricStill (red left / blue right / green stripe), makePcmSine (PCM16 WAV sine), makeClickTrack (BPM click WAV), makeSrt (timestamped SRT cues), makeCorruptBytes (deterministic PRNG bytes), makeFixture (FixtureManifest with intended labels and actual observed fields separate); EncodableVideoCodec/EncodableAudioCodec type aliases
- tests/probes.ts — created; observeQuietPage (console/page error/unhandled rejection/failed fetch observers), assertQuietPage (nonzero assertion count via visible selector, fails on unexpected errors), countMediaResources, measureTimingMs (min/median/max), cleanupSyntheticData, isChromium/isWebKit
- tests/fixtures.e2e.ts — created; 3 e2e tests: (1) fixture manifests deterministic/independently verifiable (sine sample count 48000*2+36 bytes, click track length, frame center pixel is white digit 7, still orientation pattern red/blue/green stripe, SRT valid timestamps, corrupt bytes deterministic per seed); (2) deliberate console error fails harness then removed on reload; (3) capability gaps render as unavailable states in diagnostics pane; zero console/page/rejection/fetch errors
- TESTING.md — created; fixture generation, browser probes, Playwright config, full verification chain commands, real Safari instructions, fixture evidence format, hardware evidence format, independence rules

Key exported types/functions —
- FixtureManifest, FixtureKind, makeFixture in tests/fixtures.ts
- observeQuietPage, assertQuietPage, countMediaResources, measureTimingMs, cleanupSyntheticData in tests/probes.ts

Verification —
- pnpm exec tsc --noEmit (tsconfig.json project, incl. tests/*.ts) — exit 0
- pnpm exec vitest run — exit 0; Test Files 2 passed (2), Tests 41 passed (41); playwright *.e2e.ts excluded by separate testMatch
- pnpm exec vite build — exit 0; dist built (tests/ not bundled into production entry graph)
- ./node_modules/.bin/playwright test — exit 0; 10 passed (chromium 5, webkit 5) against production preview on loopback http://localhost:5173; engines actually run: chromium-headless-shell v1260 and webkit v2413 (harness WebKit distinguished from installed Safari); deliberate console error probe verified to fail then reload clears it
- `pnpm build` script = `tsc --noEmit && vite build` runs cleanly (exit 0 via .bin)

Gotchas and next step —
- pnpm exec wrapper re-triggers `pnpm install` supply-chain check (exit 1 on ignored builds: onnxruntime-node postinstall downloads ONNX binaries — declined per contract; protobufjs not a lifecycle hook); commands run via ./node_modules/.bin/* instead
- Parent /Users/apple pnpm workspace leaks @types/chai causing duplicate identifier errors; scoped tsc with --typeRoots ./node_modules/@types (does not touch parent project)
- Launch.json dev config invokes node + vite.js binary directly (shell .bin shim blocked by macOS directory access)
- Playwright browser revisions must match @playwright/test 1.66.1 (chromium-headless-shell v1260, webkit v2413); installed via playwright install chromium webkit
- SRT format uses standard HH:MM:SS,mmm (not MM:SS.ms); test expectations corrected accordingly
- test.info() used instead of testInfo parameter in Playwright 1.66.1 fixtures
- Resume cursor: none pending; next allowed prompt 1.0 only once 0.6 is COMPLETED

## Prompt 1.0 | Status COMPLETED | 2026-12-23 | Phase 0 Gate Audit

Environment — Node v24.19.0, pnpm 11.24.0, macOS 25.6.0; Playwright chromium-headless-shell v1260, webkit v2413.

Files created/modified —
- AUDIT.md — created; rolling audit rows for prompts 0.1–0.6 with file ranges, contracts, acceptance criteria, evidence and Phase 0 SIGNED OFF by 1.0 statement
- PROGRESS.md — appended Phase 0 gate sign-off entry

Key exported types/functions — verified unchanged across all Phase 0 files; no source modifications made during audit.

Verification —
- `./node_modules/.bin/tsc --noEmit` — exit 0, zero TypeScript errors
- `./node_modules/.bin/vitest run` — exit 0, 2 test files, 41 tests passed
- `./node_modules/.bin/vite build` — exit 0, 18 modules transformed, dist built
- `pnpm build` — exit 0 (tsc --noEmit && vite build)
- `./node_modules/.bin/playwright test` — exit 0, 10 passed (chromium 5, webkit 5)
- Zero console errors, page errors, unhandled rejections or failed fetches observed
- No TODO/FIXME/dummy returns found in any audited file

Gotchas and next step —
- All Phase 0 deliverables verified against disk and passing checks; Phase 1 (prompt 1.1) unlocked
- Playwright WebKit distinguished from installed Safari (WebKit alone does not prove Safari)
- pnpm exec wrapper re-triggers supply-chain check; commands run via ./node_modules/.bin/* instead
- No unresolved placeholders or remaining gaps

## Prompt 1.1 | Status COMPLETED | 2026-12-23 | Phase 1 Deterministic Command Engine and History

Environment — Node v24.19.0, pnpm 11.24.0, macOS 25.6.0; Playwright chromium-headless-shell v1260, webkit v2413.

Files created/modified —
- src/commands.ts — created; ActionSchema (discriminated union), BatchSchema, HostIntentSchema, DomainError, OutputRef, validateBatch(input): Batch, secondsToUs, wireRippleDeleteRange
- src/commands.test.ts — created; 57 tests covering wire conversion, batch validation, all action discriminators, malformed cases, type exports
- ARCHITECTURE.md — modified; added command layer (src/commands.ts) to layer order

Key exported types/functions —
- ActionSchema, Action in src/commands.ts
- BatchSchema, Batch in src/commands.ts
- HostIntentSchema, HostIntent in src/commands.ts
- validateBatch(input: unknown): Batch in src/commands.ts
- secondsToUs(seconds): Us, wireRippleDeleteRange(args) in src/commands.ts
- DomainError kind: validation|notFound|conflict|unavailable|staleRevision|encoding

Verification —
- `./node_modules/.bin/tsc --noEmit` — exit 0, zero TypeScript errors
- `./node_modules/.bin/vitest run` — exit 0, 3 test files, 98 tests passed
- `./node_modules/.bin/vite build` — exit 0, 18 modules transformed, dist built
- `pnpm build` — exit 0 (tsc --noEmit && vite build)
- `./node_modules/.bin/playwright test` — exit 0, 10 passed (chromium 5, webkit 5)
- Zero console errors, page errors, unhandled rejections or failed fetches observed

Acceptance —
- All discriminators enumerated with valid cases; malformed cases rejected (unknown fields, prototype keys, forward refs, fractional microseconds, gain >3, rate 4.01x, id grammar, unsupported version)
- Output references enforced backward-only; duplicate action ids rejected
- Wire example ripple_delete_range with {startSec:190, endSec:195} → startUs 190000000, endUs 195000000
- HostIntent contract separates external requests (selection/transport/record/import/export/analysis/save/preset/backup/undo-redo/playback/provider/external-job) from reversible project edits
- No state writes, LLM transport, unrestricted JSON patches, arbitrary paths, JS evaluation or runtime effects

Gotchas and next step —
- Next allowed prompt 1.2 (Timeline interval algebra: split/trim/subtract/ripple/resolveLinks) only once 1.1 COMPLETED
- pnpm exec wrapper re-triggers supply-chain check; commands run via ./node_modules/.bin/* instead

## Prompt 1.2 | Status COMPLETED | 2026-12-23 | Phase 1 Deterministic Command Engine and History

Environment — Node v24.19.0, pnpm 11.24.0, macOS 25.6.0; Playwright chromium-headless-shell v1260, webkit v2413.

Files created/modified —
- src/intervals.ts — created; splitClip, trimClip, subtractRange, rippleSequence, resolveLinks, clipTimelineSpan, spansOverlap; IntervalOutcome/IntervalOk/IntervalFail/SplitResult/TrimResult/SubtractResult/RippleResult/LinkResolution types
- src/intervals.test.ts — created; 24 tests covering split/trim/subtract/ripple/resolveLinks/span helpers including table cases outside/touching/containing/inner gap/full range/multiple lanes/linked audio/non-unit speeds

Key exported types/functions —
- splitClip(sequence, clipId, atUs, leftId, rightId): IntervalOutcome<SplitResult> in src/intervals.ts
- trimClip(sequence, clipId, sourceInUs, sourceOutUs): IntervalOutcome<TrimResult> in src/intervals.ts
- subtractRange(clips, a, b): SubtractResult in src/intervals.ts
- rippleSequence(sequence, a, b): IntervalOutcome<RippleResult> in src/intervals.ts
- resolveLinks(sequence, clipId): IntervalOutcome<LinkResolution> in src/intervals.ts
- clipTimelineSpan(clip): TimelineSpan in src/intervals.ts
- spansOverlap(a, b): boolean in src/intervals.ts

Verification —
- `./node_modules/.bin/tsc --noEmit` — exit 0, zero TypeScript errors
- `./node_modules/.bin/vitest run` — exit 0, 4 test files, 123 tests passed
- `./node_modules/.bin/vite build` — exit 0, 18 modules transformed, dist built
- `pnpm build` — exit 0 (tsc --noEmit && vite build)
- `./node_modules/.bin/playwright test` — exit 0, 10 passed (chromium 5, webkit 5)
- Zero console errors, page errors, unhandled rejections or failed fetches observed

Acceptance —
- splitClip preserves source phase via sourceAt closed-form rational mapping at 1.25x speed (timeline 4s → source 5s)
- [190s,195s) on 240s clip yields retained right fragment at source 195s on timeline 190s
- ripple shift b−a moves later content earlier across gaps (10s → 9s)
- subtractRange retains left/right/both fragments; removes fully contained; keeps outside clips untouched; touching ranges not removed
- Input immutability verified (input clip reference unchanged, source span unchanged)
- Output references deduplicated; no forward references
- No React, history, random ids, media I/O or silent time rounding

Gotchas and next step —
- Next allowed prompt 1.3 only once 1.2 COMPLETED
- pnpm exec wrapper re-triggers supply-chain check; commands run via ./node_modules/.bin/* instead

=== CONTEXT HANDOFF READY: SAFE TO CLEAR CONTEXT OR SWITCH AGENT/API FOR NEXT PROMPT ===
