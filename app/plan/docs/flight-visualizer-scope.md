# Flight visualizer and better flight model — scope

> **Paused by Logan, 2026-12-17.** Scope/documentation only; no more implementation or beta for now.
> [Complete checkpoint and resume point](dev-checkpoint-2026-12-17.md).

Status (2026-12-17): **implementation in progress on `dev`: trajectory adapters, playback/comparison and GPU 3D scene coded; native emulator interaction checks passed for playback/camera/comparison; E1 explicit release controls implemented. Physical-phone performance and release gates pending. No beta.**
Ease-of-use work is implemented (`slim-scope.md`). Logan requested continued implementation with no beta yet. This is the next independently evaluable workstream,
not a dependency for adding or browsing discs. Work on `dev`; use the existing beta publishing rules.

Logan, 2026-12-17: “Keep going with this, and also scope the 3d or better flight stuff, and visualizer”.
This scopes an in-app flight visualizer, including 3D, and a separate investigation of better flight behavior.
It does not treat a nicer rendering as evidence of a more accurate model.

## Confirmed scope and delivery order

Logan confirmed on 2026-12-17 that the engine preparation and physics improvements discussed in this session belong
with the visual and flight work. Treat this as one workstream with staged delivery:

1. **Engine preparation (E0):** separate throw, disc profile, environment and trajectory output so the visualizer and
   later models share clear boundaries. Preserve baseline adapters and parity contracts.
2. **Playback and comparison (V1):** animated current flight lines and a shared comparison scale.
3. **3D preview (V2):** real height/time from the existing sim, camera presets/rotation and timed playback.
4. **Better release inputs (E1):** independent launch speed/spin, elevation/nose, release height, and explicit
   mass/environment assumptions; compare discs with a shared physical throw.
5. **Better disc behavior (E2 / M1–M2):** replaceable aerodynamic profiles, wider class coverage, evidence-backed
   coefficient mapping and fitting, and separate validation of a candidate model.
6. **Further physics (E3):** investigate spin decay, fuller rotational dynamics, gusts, sloping ground and eventually
   skip/bounce/roll in that staged scope. Air-density parameterization belongs with E1. Ground interaction remains
   a later phase after airborne flight; each extension retains its stated data and evaluation prerequisites.

Ease-of-use remains the first app beta. These flight slices need not be bundled into one large release. Detailed
interface choices, model selection and promotion remain subject to the gates below; this is confirmation of scope,
not a claim that a particular physics extension will improve predictions.

## Product outcome

Choose a disc, see its intended line clearly, replay it, and explore how release settings change it. Compare two
discs under identical conditions. A beginner can understand the first screen; deeper inputs remain available.
Everything runs offline on the phone. Development-time AI research may help build the model; there is no runtime
AI service, account, telemetry, map download, or additional permission.

## What exists — code inspected 2026-12-17

| Surface | Actual capability | Implication |
| --- | --- | --- |
| `legacyPhysics.ts` + `FlightArcSvg.tsx` | Empirical top-down Bézier shape and a separate estimated-distance calculation | Can animate its path now; has no physical height or time series |
| `physics/sim/simulateShot.ts:shoot()` | Integrates the existing model and samples 200 x/y/z points at equal time intervals; returns `tEnd` | Already has the data needed for a timed 3D trajectory |
| `simulateShot()` | Converts UI inputs to launch parameters, mirrors lateral output for throw style, then returns only rounded x/y | Add a separate full-trajectory adapter; preserve this existing parity contract |
| `SimArcSvg.tsx` | Projects x/y into a fixed SVG field and clamps lateral display | Not a world-coordinate renderer; do not reuse its scaling/clipping for 3D or comparisons |
| Shotshaper coefficients | Four driver archetypes: fd2/cd1/cd5/dd2 | An arbitrary selected mold is an approximation to an archetype, not measured mold-specific data |
| Flight Shaper | Owned-disc or manual selector, throw style, five sliders, opt-in sim, sim crosswind and archetype override | Evolve this tab; do not add another permanent tab |

The owned-disc selector currently reads all owned discs, despite its internal “bag” naming. Preserve access to the
whole collection and make Bag / All discs clear in the picker. Existing defaults map speed rating to launch speed
and spin approximately; launch pitch is fixed at 15 degrees and height at 1.3m. Weight defaults to 175g and is
clamped to 140–200g. These are implementation assumptions, not measurements of the user's throw.

## One coherent flight screen

Keep the Flight Shaper tab for now. A new visualizer occupies its existing pinned flight area, with an optional
full-screen view. Enter from the tab or **View flight** on an owned disc; the latter opens the selected disc without
requiring another picker step. Opening a disc must not silently overwrite saved global throw preferences.

Default surface:

1. Disc selector with mold/manufacturer and flight numbers. Searchable picker, Bag first, All discs available.
2. Flight canvas, with visible tee, ground line/plane, landing marker, and direction of travel.
3. Play/pause, replay, scrubber, and optional **Compare**. A static whole path is always visible; playback is optional.
4. Throw style and release controls grouped below the canvas. Start with arm effort, hyzer, and head/tailwind;
   nose and spin remain in a collapsed **More controls** section. Sim-only controls are shown only in sim mode.
5. Reset restores the current model's release defaults and leaves the selected disc and camera alone.

Use plain labels with units where inputs really have units. Current percentage effort and wind slider values must
not be relabeled as measured launch speed or real wind speed. Retain neutral-reference comparison in the existing
legacy view; explain the dashed line only when present. Advanced model selection belongs under More controls.

## V1 — playback and two-disc comparison on the current model

The first visual beta improves what is already available for all discs:

- Animate a disc marker along the existing legacy curve. Its scrubber is labeled **Flight progress**, 0–100%, not
  seconds; there is no physical duration in this model. Marker bank/spin is decorative unless sourced from a model.
- Preserve the exact top-down shape. Do not change physics coefficients, stability, or estimated distance to make
  the animation look better. Distance remains visibly an estimate, not a measured landing position.
- Compare at most two owned/manual discs using the same throw style and supported release settings. Discs remain
  independent records even when the mold matches. Use solid/dashed paths plus labels, not color alone.
- Both paths use one shared display transform. If an estimated-distance scale is used, derive it explicitly from
  the existing estimate and mark it as estimated. Do not independently normalize both discs to the same length,
  which would hide distance differences. Never interpret SVG coordinates as physical metres.
- No invented side view or lifted 3D height on a legacy curve. The current model supports a top view only.

V1 exit: one disc is understandable without playback; changing a setting updates its line; comparing two discs does
not silently change the first disc or either stored record. Camera and playback changes do not recompute physics.

## V2 — rotatable 3D simulation preview

Add an explicit **3D simulation preview** entry. Entering it clearly selects the existing experimental sim; a camera
switch must never silently substitute one physics model for another. Within sim, Top / Side / 3D are projections of
one identical trajectory. Returning to the legacy model restores its top view and supported settings.

The preview contains:

- A plain ground grid and vertical height reference, disc marker, trajectory trail, ground shadow, and landing marker.
- Tee-oblique default camera. One-finger drag rotates within bounded elevation; pinch zooms; **Reset view** restores
  the tee camera. Top and Side are one-tap presets. Start without free pan, terrain, trees, baskets, or map scenes.
- Play/pause, replay, and one scrubber. Sim playback uses the returned duration in seconds; flight ends at the first
  modeled ground contact. No invented bounce, skip, roll, or terrain collision.
- Height, carry, and duration labeled **simulated**. Render metres/feet consistently. Round displayed values sensibly;
  integration precision does not imply prediction accuracy.
- A persistent short **Experimental · driver archetype approximation** cue; chosen archetype available in details.
  For speed ≤8, state explicitly that the model has no putter/mid/fairway coefficients. It is still an experimental
  preview, with no claim of accurate flight for those discs.
- Compare up to two sim trajectories after single-disc 3D works. Same inputs, camera, origin, units, axes and time;
  when one lands first, hold its marker at landing while the other finishes. Use the same mass assumptions when
  weights are missing, and disclose them in details.

### Data and rendering approach

Add a full-trajectory wrapper beside `simulateShot()`, returning finite samples `{t,x,y,z}`, model/archetype identity,
units, and assumption metadata. Reuse the engine's existing equally timed samples. Keep the rounded x/y adapter and
its parity tests intact. Apply throw-style lateral mirroring consistently to the full output; don't apply it again
in the camera. Keep world z as height. Launch height is not a camera offset. Disc orientation is optional and must
not be inferred from position alone then advertised as simulated bank.

**Quality direction confirmed by Logan, 2026-12-17:** the visualizer should be fast and impressive. The early app
framework choice is not a ceiling on visual or physics ambition. Preserve the local-first app and isolate rendering
and simulation so either can grow without a whole-app rewrite.

Rendering decision: use native GPU graphics for the 3D scene; retain SVG for lightweight illustrative 2D and a
recoverable fallback. The initial projected-SVG prototype helped establish coordinate/adapter tests but is not the
final 3D quality target. Use a lit disc marker, depth-correct flight trails, ground grid/shadow, orbit/pinch controls,
and shared-scale comparisons. Avoid a React reconciliation per animation frame: update GPU objects per frame and
refresh textual progress at a lower rate; static scenes render on demand.

Verified compatibility sources: [Expo 57 GLView](https://docs.expo.dev/versions/v57.0.0/sdk/gl-view/) provides native
OpenGL ES rendering; [React Three Fiber's native installation guide](https://r3f.docs.pmnd.rs/getting-started/installation#react-native)
documents its Expo GL path and React 19 pairing. Installed exact versions: `expo-gl` 57.0.5, `three` 0.180.0,
`@react-three/fiber` 9.8.2, `@types/three` 0.180.0. Package licenses identify MIT. No remote textures, models or scene
assets are used. Native debug build and a separate GL-from-source build passed. Merged release manifest retains
INTERNET and VIBRATE, plus the AndroidX-generated app-private signature permission; GL adds no platform permission.
F-Droid's actual source scanner/reproducibility checks remain a gate before an official release, not a result claimed
from a local debug build. Native performance on a physical phone remains to be measured.

Keep simulation separate from rendering: compute on settled release-input changes, cache the result, and animate or
rotate it without re-integrating. Latest input wins when updates overlap. Pause playback when the tab loses focus
or the app backgrounds. Respect reduced-motion settings: static by default, explicit playback still available.

V2 exit: real x/y/z produces coherent Top / Side / 3D views, all views agree on landing, changing camera never changes
the trajectory, and the real phone stays responsive. If the SVG spike fails the performance gate, record the result
and evaluate a renderer before implementing the full feature; do not ship a slow scene as a completed gate.

## M1 — better flight behavior: bounded research before tuning

Separate renderer work from model work so the visualizer can ship without waiting for research. Preserve legacy as
the default and preserve the existing sim as a reference. A candidate lives beside them, e.g. `physicsV2.ts`, with
its own adapter and tests. It does not alter Disc Suggest scoring or stability categories.

The research deliverable is a short evidence ledger and a candidate recommendation:

- **DOCUMENTED:** equations, measured coefficient sets, datasets and their licenses, input ranges and limits.
- **INFERRED:** mappings from manufacturer flight numbers to model parameters and choices for missing inputs.
- **UNKNOWN:** unsupported disc classes, mold/run/plastic differences, missing release parameters and prediction error.
- Evaluate whether improving input mapping to the existing solver is sufficient, or a separate empirical/class-based
  model is more useful across putters, mids and drivers. Do not assume a bigger solver is the answer.
- Research and reasoning can use frontier models during development. Synthetic AI trajectories are hypotheses;
  they are not independent real-throw validation or a source of measured mold coefficients.

Primary starting points:

- [Giljarhus et al. (2022)](https://link.springer.com/article/10.1007/s12283-022-00390-5): CFD + rigid-body model tested
  against measured throws. The paper reports similar flight patterns and distance errors below 20% in its experiments;
  that finding does not validate this app's rating-to-launch mapping or every catalog mold.
- [Shotshaper source](https://github.com/kegiljarhus/shotshaper): basis for the vendored solver and parity-tested port.
- [University of Waterloo trajectory-identification thesis](https://uwspace.uwaterloo.ca/items/fdcda51d-b752-4669-95e1-af5bf77da735):
  candidate follow-up source; inspect the methods, available data and license before adopting anything.
- The local research index `app/references/README.md` and `RESEARCH.md` §7 contain prior work, not permission to treat
  unverified historical interpretations as measured facts.

### Evaluation gates — before tuning

1. **Freeze cases and metrics.** Name the supported classes/inputs, benchmark cases, tolerances and evidence for each
   expected behavior before tuning. Include mirrored throws, low/high effort, hyzer/anhyzer, nose changes and wind.
   Directional expectations need a stated regime; avoid universal assertions such as “headwind always adds distance”.
2. **Numerical gate.** All supported cases terminate, return finite output, obey documented mirror invariants, and
   handle boundaries without exploding. Real 3D models stop at ground contact. No regression of the existing parity
   or legacy fixtures; matching those fixtures is not itself proof that the candidate is better.
3. **Observed-data gate.** Preserve `PORT_PLAN.md`'s existing minimum of ten real throw observations and explicit Logan
   approval before replacing the default. Ten is a pilot floor, not proof of general accuracy. Record disc, throw
   style, release estimates, wind, carry/lateral landing and measurement uncertainty where available. Missing inputs
   remain missing; do not fit them independently to make every throw agree. No in-app GPS/fieldwork feature is needed.
4. **Independent evaluation.** Split calibration and held-out observations before fitting. Evaluate carry and lateral
   error for every baseline that can express them, plus height/time only where measured and predicted. Freeze split,
   tolerances, and acceptable regression limits once actual data quality is known, before tuning. If ten throws are
   too few to support the class claim, narrow the claim or gather more observations; don't silently lower the gate.
5. **Promotion gate.** Compare against the baseline on held-out data and show a side-by-side beta. Record null results
   and failures by class. Default replacement needs improved results for the claimed use, no unexplained supported-case
   regressions, and Logan's explicit approval. Otherwise keep it experimental or stop it.

A “believability” beta can judge useful visuals and recognizable flight shape before observed-data collection. Label
that verdict subjective and retain experimental status. It cannot satisfy the accuracy/promotion gate.

Do not show a probabilistic landing ellipse without a validated error model. A later input-sensitivity envelope may
show outcomes from specified release variations, labeled **input variation**, never “95% accurate” or personal accuracy.

## Engine preparation and physics expansion — scoped 2026-12-17

Logan asked how flight behavior can improve now and prepare for additional physics. Recommended sequence below.
Logan confirmed these belong in the visuals and flight improvement scope on 2026-12-17.
Their delivery is staged below; performance and prediction gains remain unmeasured. Including the later physics
extensions does not remove their evidence prerequisites or the explicit gate for replacing the default model.

### Diagnosis: input mapping and disc coverage before solver complexity

The default legacy engine adjusts turn/fade with empirical modifiers and draws a curve. The optional sim already
includes gravity, angle-dependent lift/drag/pitching moment, mass, inertia, air-relative velocity, and a wind profile
which changes with height. These do not need to be added again.

Its important limitations, verified in the current app code:

- `baseLaunchSpeed = 6 + pdgaSpeed * 1.3`; the effort slider multiplies that. Switching disc speed ratings at the
  same effort changes physical launch speed automatically. This is a heuristic, not a measured throwing model.
- Glide is not used by the sim adapter. Turn/fade mainly determine a discrete archetype through their sum; many
  distinct flight-number combinations select identical aerodynamic tables. The rating-to-physics mapping is coarse.
- Actual launch elevation is fixed at 15 degrees and launch height at 1.3m. Nose angle is separately passed to the
  solver, so adding elevation must preserve that distinction rather than count the same angle twice.
- Mass is used, but geometry and inertia profiles come from four drivers. Supplying a putter's mass does not turn a
  driver coefficient table into putter aerodynamics.
- Spin is held constant throughout a throw, inferred from launch speed then multiplied by the slider. Attitude uses
  a simplified gyroscopic precession model; no general angular-velocity dynamics or release wobble state is integrated.
- Air density is fixed at 1.225 kg/m³. Wind has a height profile but no time-varying gust component. Ground contact
  ends the simulation; neither contact physics nor terrain response exists.

### E0 — small interfaces that preserve options

Introduce three plain data boundaries alongside existing functions, without a generic plugin/event framework:

1. **Throw:** explicit launch speed (m/s), spin (rad/s internally, RPM in advanced UI), velocity elevation, disc nose
   relative to the launch direction, hyzer/bank, release position and spin handedness. Document axis, sign and angle
   conventions together. Simple UI effort presets map into this object; estimated values carry assumption metadata.
2. **Disc profile + environment:** mass, diameter, principal inertia, coefficient source and valid range; environment
   has air density, gravity, wind definition and ground reference. Separate a catalog mold's descriptive ratings from
   its resolved aerodynamic profile. Unknown quantities use explicit defaults with provenance, not invented measurements.
3. **Trajectory:** model/profile IDs and versions, assumptions, termination reason, and finite samples of time and
   position in metres. Velocity, orientation and spin are optional only when the engine actually provides them. Declare
   capabilities so legacy path progress cannot be mistaken for physical time/height and the renderer doesn't fabricate it.

A separate legacy adapter can supply a normalized illustrative path and its estimated distance, without claiming a
full physical trajectory. Sim supplies time/height. Both render through one projection layer with explicit capabilities.
Keep existing entry points and parity fixtures as reference adapters; do not rewrite the faithful port in place.

Exit: exactly the same baseline sim outputs for equivalent explicit inputs, full height/time available to rendering,
no changes to owned-disc storage or Suggest, and no rendering dependency inside the engine. Frame-by-frame physics
state logging is development tooling only and does not become user analytics.

### E1 — better release inputs using the solver we already have

- Add explicit elevation and release height to an experimental wrapper; keep nose and launch elevation independent.
- Permit a known launch speed and spin separately. Provide one shared throw preset for comparison: selecting another
  disc holds those physical inputs fixed. Optional per-disc presets can come later if there is a real user need.
- Existing effort mode remains an approximation with documented mapping. Do not change all users' distances silently.
- Expose existing mass/density/environment parameters through the experimental path. A manual air-density preset is
  sufficient for a spike; no location/weather lookup, permissions or sensor dependency. Temperature/altitude input is
  only useful if an explicit tested conversion is supplied; do not add them as decorative controls.
- Record when weight is absent or outside the baseline solver's supported range. Preserve its established clamp in
  the baseline adapter; broadening the supported physical range needs its own evidence and boundary checks.

Exit: repeatable throws with independently controlled speed/spin/elevation/nose, comparisons use the same release,
and a documented sensitivity report shows which input assumptions dominate. This may improve usefulness and explain
bad-looking flights before any new force model is needed; improvement must still be measured against observed data.

### E2 — better disc differentiation and aerodynamic profiles

This is the highest-priority model research after E0/E1. Keep the solver capable of accepting an explicit profile
instead of only an archetype enum. New profiles live beside the four immutable reference profiles.

- Resolve diameter, mass and inertia separately from lift/drag/moment curves. Geometry helps constrain estimates;
  geometry or flight numbers alone do not identify all aerodynamic coefficients.
- Seek documented coefficient sets for putter, mid, fairway and distance classes, with usable terms and source ranges.
  “Class profile” means representative behavior, not verified behavior for every mold in that class.
- If measured profiles are unavailable, investigate a bounded empirical family fitted to actual trajectories.
  Changes to glide should have an explicit aerodynamic or empirical meaning; do not simply multiply lift by the
  catalog glide number. Turn/fade should inform an evaluated mapping to moment behavior, not arbitrary sideways force.
- Evaluate smooth interpolation or constrained parameter fitting to avoid hard archetype jumps. Interpolated
  coefficient tables are synthetic profiles and need validation; smoothness is not evidence of physical correctness.
- Allow profile provenance to state measured / class-estimated / rating-inferred. Personal stability adjustment
  remains a Suggest setting unless a separately tested mapping for flight is introduced.

Exit: profiles have licenses/provenance, distinguish the claimed disc classes and rating changes in documented ways,
and pass the M1 held-out-data gates. A candidate supported only for drivers must say so. Do not rebrand the legacy
model as physical merely by adding more coefficients to its curve.

### E3 — extra dynamics, one hypothesis at a time

| Candidate | What it could represent | Prerequisite and priority |
| --- | --- | --- |
| Spin decay | Changing angular momentum during flight, potentially changing attitude evolution | Research damping torque/decay measurements; experimental after E2, no arbitrary decay constant |
| Full rigid-body rotation | Pitch/roll/yaw coupling and release wobble beyond the current precession approximation | Quaternion attitude + angular velocity + inertia tensor and supported aerodynamic torques; high effort, justified by residual errors |
| Gusts | Response to changing wind during a throw | Wind as a function of position/time, bounded parameters, deterministic seed; later sensitivity tool, not a weather prediction |
| Air-density variation | Altitude/conditions sensitivity using the force equations already present | E1 parameterization first; no new solver required |
| Sloping ground | Earlier/later contact with an explicitly defined ground plane | Separate ground-height/intersection policy; later visualizer experiment |
| Skip, bounce and roll | Behavior after contact | Independent contact/material model plus surface data; deferred beyond airborne-flight scope |

A spinning disc already changes orientation in the current sim. “Add gyroscopic physics” is therefore too vague to
be a task: state which missing effect is being modeled and what evidence would show a gain. Spin decay cannot be
added by changing only a drawn disc's rotation; it must couple into the modeled angular dynamics consistently.
Full rotation needs credible damping/moment data as well as more state variables. Retain the current solver as a
frozen comparison and build a separately versioned candidate rather than weakening parity tests to accept changes.

The [2022 model](https://link.springer.com/article/10.1007/s12283-022-00390-5) explicitly assumes constant spin and
wobble-free release. [Turner's 2025 thesis](https://uwspace.uwaterloo.ca/items/fdcda51d-b752-4669-95e1-af5bf77da735)
reports gains from fitting coefficient models to experimental trajectories, but negligible improvement from including
wobble for its dataset; polynomial models also outperformed its neural approaches. This supports investigating
input/coefficient quality first. It does not establish that wobble or neural models can never help.

### Concrete order and promotion limits

**E0 → E1 → E2**, with visualizer work consuming E0's trajectory format. E0 is a useful preparation step even if the
model research stops. E1 is the first experimental behavior improvement. E2 is the path to broader, meaningful disc
coverage. Pick an E3 effect only when evidence indicates the remaining discrepancy is caused by that effect.

Before each experimental change, freeze its benchmark and log: hypothesis → one variable class changed → result.
Separate numerical correctness (convergence, ground event, mirror checks under mirrored wind and handedness) from
empirical accuracy. For still air, verify drag removes relative-motion energy rather than adding it; with wind,
do not incorrectly require ground-frame energy to decrease monotonically. Tighter integration tolerance should
stabilize outputs; it cannot fix wrong launch inputs or wrong coefficients.

Maintain the earlier real-throw and explicit-approval gate for default replacement. Do not fit ten different unknown
releases to ten throws then call that model validation. Make uncertainty of release measurements visible in the
research record, and require useful held-out improvement for every claim of better accuracy.

## Delivery and acceptance

| Slice | Delivers | Gate |
| --- | --- | --- |
| Ease-of-use beta | Quick add and compact Bag/All discs | `slim-scope.md` criteria and Logan's trial |
| V1 | Legacy playback, optional two-disc comparison | Same paths, honest progress/scale, readable static view |
| V2 spike | Full sim trajectory and rotating simple scene | Projections agree; phone interaction is responsive |
| V2 beta | 3D camera presets, timed playback, then sim comparison | Offline, explicit model selection, class caveats |
| M1 | Evidence ledger and candidate/model recommendation | Frozen evaluation plan; no default change |
| M2, conditional | Experimental candidate beside baselines | Numerical + observed-data + promotion gates above |

For V1/V2, acceptance also requires:

- New flight surfaces trigger no network traffic. No static third-party flight images in the interactive visualizer.
- 360dp portrait and landscape: controls are reachable, canvas remains useful, large text isn't clipped. Full-screen
  view has an obvious exit and Android Back returns to the originating disc/tab without losing edits.
- On a real Pixel 7 or better, aim for 60fps camera/playback and require at least 30fps sustained in the simple
  two-path scene. Settled slider changes update within 250ms in at least 9/10 trials; otherwise debounce/schedule or
  reduce rendering cost and repeat. Record device, build type, scene and method; do not claim results from this scope.
- No continuous animation while paused/backgrounded. Reduced motion works. Camera interaction doesn't steal slider
  gestures or scrolling; controls have 48dp touch targets and accessible labels.
- Test zero/short trajectories, extreme supported settings, corrupt/nonfinite outputs, missing weight and a deleted
  selected disc. Invalid output gives a recoverable message, never a broken or misleading scene.
- Changing a disc's color, toggling bag membership, restoring backup, or returning from Settings refreshes the picker
  without a stale/crashing selection. Exploratory settings never overwrite owned-disc flight numbers.

Update scope status and record outcomes when implementation and device testing occur, including failed spikes and
model candidates which do not improve on the baseline.


## E1 sensitivity protocol — frozen 2026-12-17 before running

Hypothesis: changing explicit release inputs changes simulated height/time/carry without requiring a new force
model. This checks parameter influence, not accuracy against real throws. Keep `dd2`, 175g, RHBH, still air,
zero nose/hyzer fixed. Reference: 22m/s, 1000rpm, elevation 15°, release height 1.3m, density 1.225kg/m³.
Vary one input at a time: speed 18/26m/s; spin 700/1300rpm; elevation 5/25°; height 0.8/1.8m;
density 1.0/1.4kg/m³. Record terminal x/y, peak z and duration. Rank sensitivity within these declared ranges
only; do not assume monotonicity, select a more favorable range after seeing results, or claim empirical accuracy.
Check equivalent-input parity, rpm conversion, nose/elevation independence, shared comparison release, input
bounds and finite ground-terminated outputs. Explicit settings remain ephemeral and opt-in.


### E1 sensitivity outcome — 2026-12-17

All 11 predeclared cases returned finite ground-contact trajectories. Equivalent explicit/baseline inputs agree
within numerical tolerance; the reference solver and its parity fixtures remain unchanged.

| Case | Downrange m | Lateral m | Peak m | Duration s |
| --- | ---: | ---: | ---: | ---: |
| Reference | 76.29 | -13.34 | 8.34 | 6.24 |
| Speed 18m/s | 46.07 | 9.19 | 6.19 | 4.46 |
| Speed 26m/s | 61.54 | -23.88 | 9.71 | 3.84 |
| Spin 700rpm | 70.11 | -30.31 | 7.55 | 5.49 |
| Spin 1300rpm | 74.93 | -5.26 | 8.91 | 6.51 |
| Elevation 5° | 48.35 | -8.92 | 2.55 | 2.73 |
| Elevation 25° | 51.37 | 3.64 | 13.94 | 6.13 |
| Height 0.8m | 75.64 | -13.69 | 7.84 | 6.16 |
| Height 1.8m | 76.90 | -12.99 | 8.84 | 6.30 |
| Density 1.0kg/m³ | 69.98 | 5.35 | 8.93 | 5.68 |
| Density 1.4kg/m³ | 65.44 | -33.54 | 7.98 | 5.60 |

Within these specific ranges, terminal downrange span is 30.22m for speed, 27.94m for elevation, 10.85m for density,
6.18m for spin and 1.26m for height (each includes the reference). Spin and density also materially change lateral
movement. Carry is not monotonic in speed or elevation: changes in bank/turn, time aloft and ground contact matter.
This is a result of the existing model under these inputs, not evidence that an actual disc behaves this way.
Input quality is therefore consequential; observed throws and aerodynamic coverage remain the next evidence gap.

### Native implementation / attempt record — 2026-12-17

- Native Expo GL + Fiber build passed; separately forcing expo-gl to build from source also passed. No new platform
  permission appeared in the merged release manifest. Exact source scanning/reproducibility remains untested.
- Three 0.187.0 failed in Hermes because its CommonJS entry uses Node's `process.emitWarning`; pinned 0.180.0.
- Mixed Three CommonJS/ES module identities broke native transform assignment. Metro now resolves one Three entry
  for Fiber and the scene; confirmed actual GPU rendering after this fix.
- Expo's dynamic-import thenable does not have `.catch`; wrapped it with `Promise.resolve` for React.lazy.
- Software-rendered Android emulator: Top/Side/3D, orbit, playback, pause, full-screen entry/Android Back and searchable
  owned-disc comparison exercised. Legacy and GPU paused positions survive tab refetch. Two same-archetype discs can
  overlap exactly: the scope does not claim mold-specific aerodynamics.
- Paused rendering uses on-demand frames. Animation updates GPU mesh positions; React textual progress is throttled
  to 10Hz. Computation is memoized, with simulation-slider inputs settled after 100ms. Camera changes do not rerun
  the solver. A real-device FPS/update-latency measurement is still required; no 60fps claim from this emulator.
- Full-screen unmount emits Expo's unsupported optional WEBGL_lose_context warning in development; no crash observed.
- Pending: physical-phone orbit/pinch and FPS, TalkBack, packet capture, exact F-Droid source/reproducible build gate,
  observed-throw accuracy evaluation and broader aerodynamic profiles. Beta remains held by Logan's instruction.


Final verification (2026-12-17): TypeScript passed; all **441 tests across 18 suites** passed. Native release JS
bundle and merged release-manifest tasks passed. Explicit-release editor rejected zero speed with inline feedback;
22m/s, 1000rpm, 25° and 1.8m applied to the trajectory. Cancel retained the applied values; Use estimated release
restored baseline mapping. Android Home/background paused playback; return stayed paused. Inactive effort/relative
spin sliders are hidden while explicit release is active, and Reset returns all conditions to baseline.

Landscape remains unverified: the app currently declares portrait orientation, so compact-layout code alone does
not establish Android landscape support. Do not count that acceptance gate as passed. The real-phone performance,
pinch, TalkBack, packet capture and observed-data gates listed above remain open. No beta is published.

Raised-font check (2026-12-17): Android emulator at system font scale 1.5 opened Flight Shaper and native GPU
full screen; Close full screen remained reachable after scrolling, and Android Back returned. Restored font scale
1.0 afterward. This is a targeted reachability check, not full TalkBack/accessibility certification.
