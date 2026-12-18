# Disc Tracker — development checkpoint

Status: **PAUSED by Logan on 2026-12-17. Documentation complete; no further implementation requested.**
Branch: `dev`. At capture, changes were **uncommitted**, including new untracked source/doc files. No new tag, beta,
official release, version bump or deployment is part of this checkpoint. Official app version remains 0.28.1.

Logan: “Scope and document all changes. Find a pausing point with scope only, no further work for now.”
This overrides earlier requests to keep implementing. Resume only when Logan asks; the existing beta hold also
persists. This document records the state, not permission to execute its future scopes.

## Direction established — do not re-ask

Make the app easy to pick up while developing a fast, impressive flight visualizer and progressively better
flight behavior. The Expo / React Native foundation stays; rendering and simulation have separate interfaces so
either can grow. Keep local-first, Android-first, F-Droid/privacy constraints. No accounts, server dependency,
analytics, new network services or weather/location permissions. The scanner remains dropped; Play Store remains
hard-paused. No default physics-model replacement without the existing evidence and approval gates.

## Implemented scope and changed-file map

These are development changes, not shipped features. Detailed designs and test records live in
[slim-scope.md](slim-scope.md) and [flight-visualizer-scope.md](flight-visualizer-scope.md).

| Files (relative to repo root) | Result |
| --- | --- |
| `app/src/components/DiscFormModal.tsx` | Mold-first add/edit; cached catalog suggestions and manual entry; optional color; explicit Bag/Collection destination; advanced details collapsed; guarded async save/retry; Save & add another; keyboard/safe-area handling; draft retained across catalog setup and flight detail. Existing fields retained. |
| `app/src/components/DiscCard.tsx` | Compact two-line rows with color, mold, flight numbers and metadata; membership control and reorder preserved; per-row SVG removed. |
| `app/app/(tabs)/index.tsx` | Bag/All discs scopes, visible Add, search/filter entry, Field view and Select discs in menu; awaited writes, membership Undo, sorted-page reveal for added discs, scroll reset on scope/filter changes. |
| `app/app/(tabs)/settings.tsx` | Catalog-section navigation anchor for setup from the add flow. |
| `app/src/components/SegmentedControl.tsx` | Optional wrapped labels and larger targets for the new scopes/destination controls. |
| `app/app/(tabs)/flight-shaper.tsx` | New visualizer integration; searchable virtualized Bag/All discs picker; optional owned/manual comparison; shared physical release/environment; settled simulation inputs; recoverable errors and deleted-disc fallback; primary vs advanced controls; explicit release editing and return to estimates. Equivalent refetches preserve paused playback. |
| `app/src/flight/trajectory.ts` | Separate legacy and full physical trajectory adapters; explicit release/profile/environment boundary; physical time/height retained; legacy uses illustrative progress/estimated scale. Reference models unchanged. |
| `app/src/flight/projection.ts` | Shared-scale Top/Side/3D projection and bounded fallback camera math. |
| `app/src/flight/explicitRelease.ts` | Opt-in speed m/s, spin rpm, elevation, height and manual density; declared exploration bounds; validation, conversion and immutable adapter around the existing solver. Nose remains independent of launch elevation. |
| `app/src/flight/{trajectory,projection,explicitRelease}.test.ts` | Reference equivalence, geometry/mirroring, playback timing, shared release, validation and declared sensitivity cases. |
| `app/src/components/FlightVisualizer.tsx` | Playback/scrubber, camera presets, orbit/pinch handlers, full screen, comparison labels, focus/background pause, reduced-motion handling and recoverable projected fallback. |
| `app/src/components/FlightGpuScene.tsx` | Native GPU grid/ground, flight paths, enlarged lit disc markers and shadows; precomputed trajectories; mesh updates per frame, text reports at 10Hz, demand rendering while paused. Marker orientation is illustrative. |
| `app/src/components/PhysicalReleaseControls.tsx` | Separate release-edit modal with numeric drafts, inline validation, Apply/Cancel and keyboard-friendly scrolling. Inputs remain ephemeral; no DB/backup schema changes. |
| `app/package.json`, `app/package-lock.json` | Exact additions: expo-gl 57.0.5, Three 0.180.0, Fiber 9.8.2, Three types 0.180.0. No app version bump. |
| `app/metro.config.js` | Resolve Three to one module instance across native Fiber/CommonJS and scene imports; prevents native transform identity failure. |
| `app/app/tutorial.tsx` | Updated add/bag flows, playback/comparison, 3D and explicit-release instructions. |
| `AGENTS.md`, `app/PORT_PLAN.md`, `app/plan/docs/slim-scope.md`, `app/plan/docs/flight-visualizer-scope.md` | Orientation, scope, implementation state, acceptance gates and attempt/results records. |
| `app/plan/docs/fdroid-submission.md` | Last checked official inclusion/build-server status and distinction between merged memory fix and an actually successful server build. |

No edits to `vendor/shotshaper/`, frozen `legacyPhysics.ts`, or the faithful `src/physics/sim/` reference engine.
Suggestion/stability behavior and persisted owned-disc formats are unchanged. Bag's editor flight preview still
uses the existing detail modal; routing it into the new visualizer is not implemented.

### Separate website/VPS changes already in the working tree

These came from the earlier deployment detour. Preserve them separately; they are not a dependency of Android
flight work and must not accidentally be bundled into a flight-only commit. No fresh deployment validation was
performed at this pause. Their local text does not by itself establish the current live VPS layout.

| Files | Local changes |
| --- | --- |
| `deploy.sh` | SSH alias/configurable host; main/clean-tree checks; dry-run rsync; fast-forward pull; code sync to `/opt/disc_tracker`; permissions, system service restart and local health check. |
| `tools/trydiscs-sync.js` | Publisher targets `flyboybyte:/var/lib/disc_tracker/data/catalog/`; comments/output updated. |
| `docs/vps-catalog-hosting-proposal.md`, `app/plan/docs/catalog-v2-scope.md` | Notes about the proposed/current separated code/runtime paths. |
| `AGENTS.md` | Also contains website/VPS orientation changes; inspect hunks if later splitting commits. |

## Verification already completed — no new runs at pause

- TypeScript passed. All **441 tests / 18 suites** passed after explicit-release logic was added.
- Native debug build, separate Expo GL source-build check, final release JavaScript bundle and release-manifest
  tasks passed. Local manifest allowlist script found only INTERNET and VIBRATE. The final merged manifest also
  has the AndroidX-generated app-private signature permission, not a new platform permission.
- Disposable emulator: quick add/repeated entry, catalog autofill, destination/color persistence, double-save
  protection, injected DB failure/retry, advanced-field preservation, membership Undo, pagination and draft return.
- Native GPU actually rendered. Playback/pause, Top/Side/3D, orbit, full screen/Android Back, searchable comparison,
  paused tab refetch and background pause checked. Explicit release rejects invalid speed; Apply changes trajectory;
  Cancel retains applied values; returning to estimates restores baseline. Targeted 1.5× text/keyboard checks passed.
- Frozen E1 sensitivity protocol and all 11 results are in the flight scope. Speed/elevation/spin/density materially
  affect modeled paths; release height had smaller influence in the declared range. This is not observed accuracy.
- Failed spikes and fixes retained in the flight scope: Three 0.187 Hermes incompatibility, duplicate Three module
  identity, Expo dynamic-import thenable behavior. Optional context-loss warning remains in development on unmount.

Software emulator checks establish functionality, not physical-phone FPS. Same-archetype molds can overlap exactly.
There is still no putter/mid aerodynamic dataset. Simulation remains experimental. Landscape is unverified and the
app currently declares portrait orientation. No new claim of measured usability or real-world flight accuracy.

## Scoped next work — parked, not started

| Slice | Concrete scope | Exit condition / constraint |
| --- | --- | --- |
| Consolidate current changes | Review complete diff and split Android, documentation and unrelated VPS changes into coherent commits when work resumes. Preserve untracked files. | Reviewable checkpoints; no accidental deployment/version/tag changes. |
| Phone validation | Use a real phone; test camera/pinch/playback with two paths, paused/background behavior, large text, TalkBack, release editor and real bag entry. | Record device/build/method; aim 60fps, require 30fps sustained; settled updates within 250ms in 9/10 trials; meaningful usability findings. Existing flight-scope gates stay fixed. |
| Privacy/distribution validation | Packet-capture the new surfaces; run clean-prebuild manifest audit in a throwaway checkout; exact F-Droid source scan/reproducibility checks for GPU dependencies. | Offline visualizer, no added platform permission/remote assets; demonstrated F-Droid build compatibility. No beta or official release without Logan lifting the hold. |
| E2 aerodynamic research | Find licensed/provenanced coefficient data across driver/fairway/mid/putter classes; assess explicit profile interfaces and bounded candidates beside frozen references. | Evidence ledger, documented validity ranges, numerical checks and held-out observed-throw evaluation. Flight numbers alone do not establish aerodynamic coefficients. |
| E3 additional dynamics, conditional | Pick one evidenced residual effect: spin decay, fuller rotation, gusts or ground interaction. Specify hypothesis and benchmark before coding. | Useful measured improvement over baseline; retain failed/null results. No arbitrary new forces or default replacement. |
| UX refinements, optional | Evaluate direct Bag-to-visualizer navigation, portrait/landscape strategy and further scene polish after device feedback. | Explicit scope and draft/back-navigation behavior; no whole-app rewrite. None of these are implemented or promised for the next release. |

## F-Droid checkpoint

Last checked **2026-12-17**, not rechecked during this documentation-only pause: inclusion MR !52998 merged;
memory fix !62317 merged on 2026-12-15; listing API still returned 404. Latest published build logs still used the
old overwritten JVM recipe. No proof yet that the corrected build-server recipe succeeded. Resume from
[fdroid-submission.md](fdroid-submission.md), not from “merged means live.”

## Delivery authorization — 2026-12-17

After the pause, Logan explicitly requested “push it all.” All current changes are included in the commit/push
handoff, with VPS tooling separated from the Android work. This authorizes repository delivery only; implementation
and beta/release/deployment holds remain in force. Uncommitted-file descriptions above record the pre-delivery
snapshot; inspect current git status rather than assuming they still apply. Ignored local artifacts stay local.

## Literal resume point

Read this checkpoint, then the two scope docs. Inspect `git status` and branch history before any changes; the capture-time inventory above predates the
subsequent commit/push authorization. Local build logs, test scripts and screenshots are in ignored `.codex-work/` and
are optional supporting artifacts; the durable record is in these tracked-path docs. The task's emulator and Metro
server were stopped before this pause. No background work or follow-up release is scheduled.

The next useful execution step, once Logan resumes, is diff consolidation and a physical-phone validation pass.
Broader physics work stays scoped until the relevant evidence is available. **Stop here now.**
