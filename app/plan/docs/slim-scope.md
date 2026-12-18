# Slimming the app down: scope

> **Paused by Logan, 2026-12-17.** Scope/documentation only; no more implementation or beta for now.
> [Complete checkpoint and resume point](dev-checkpoint-2026-12-17.md).

Status (2026-12-17): **slices A/B implemented on `dev` and checked in an Android emulator; phone beta evaluation pending.** Work goes on `dev`. Logan asked to scope this work on 2026-12-17; the detailed design remains a recommendation to review in a beta.

Logan, 2026-12-15: "the branch's model and scanning idea im not going to go with, i think where we should actually go
is slimming this down into easier to use, and see where we go from there".

Clarified the same day: "slimming as far as ease of use, fdroid and privacy still while rolling and exploring features
that would make this app more appealing for use." So two tracks: make it easier, and explore features worth opening it
for. F-Droid and privacy stay as they are. Logan also said they haven't used the app for months, so there is no list of
daily annoyances to work from; ideas need trying in a beta.

## Ease of use (PROPOSED by Claude, none decided)

1. **Add a disc in a few taps.** Search the mold, tap it, pick a color, done. Everything else behind "More".
   (Was S1 "quick add" in the old scanner scope; it never needed the scanner.)
2. **Cut or hide the rarely used disc fields**: personal stability adjustment, role tag, wear estimate.
3. **Fewer controls on the Bag screen**: scope, filters, sort, arc view, view toggle and an overflow menu all compete now.
4. **Fewer tabs.** Five today. For example, fold Flight Shaper and Disc Suggest into one.
5. **Shorter Settings.** About ten sections today.

Hiding something must not drop its data: existing values, backups and CSV stay intact.

## Features to explore (PROPOSED by Claude, none decided)

All fit offline, no account, no new permission. None found in the app or the graveyard on 2026-12-15.

1. **Open to "Start a round".** One tap to scoring, last course and players already filled in.
2. **Your stats from rounds you already logged**: best round per course, average, birdies, trend.
3. **Ace wall**: the disc, course, hole and date for each ace.
4. **Lost and lent discs**: mark a disc lost or lent to someone, so the bag stays true.

## First priority (Logan, 2026-12-15)

> "i need to make it 2 or 3 times easier to open add a disk and view my collection and bag"

This comes before the feature ideas. The following is the recommended first pass, scoped on 2026-12-17 from
`app/(tabs)/index.tsx`, `DiscFormModal.tsx`, `DiscCard.tsx`, the catalog loader, and the shipped UI audit.

## First pass: add, find, and pack discs

### Outcome

Open the app and recognize your bag immediately. Add a disc without scrolling through a form. Find any owned disc
and move it into or out of the bag with one clear control. Keep the existing offline and privacy model.

This pass covers the Bag tab and its add/edit flow. Tab consolidation, Settings restructuring, new flight models,
photos, labels, round features, and bag-gap analysis stay outside this pass. No website port or official release is
required to evaluate it; use a `dev` beta through the existing beta publishing flow.

### What the current code actually does

- Bag opens on Today's Bag, with Collection showing **all owned discs**, including those in the bag.
- Filters, sorting, arc orientation, and the stability legend are already collapsed by default. The older proposal
  overstated how much is always visible; do not repeat that cleanup as if it were new work.
- Add starts with Manufacturer, then Mold; typing the mold already offers local catalog suggestions. Color is after
  the flight numbers, throw style, stability adjustment, role, wear, and notes. The save footer is fixed, but reaching
  color requires scrolling. Saving closes the form.
- New-disc UI state omits `inBag`; new discs are not directly added to the visible bag by this flow. The new add flow
  must explicitly pass and persist its chosen destination so UI and SQLite agree.
- Each card repeats manufacturer, mold, four separate flight-number cells, plastic/weight, type, stability, optional
  notes/use, a flight thumbnail, and the bag control. This makes scanning a bag expensive in screen space.
- These findings come from code inspection, not a timed device study. The previous “about 9 actions” was an estimate.

### 1. Add sheet: name, color, destination, save

Opening **+ Add disc** focuses a single mold-search input and opens the keyboard. No manufacturer field precedes it.
Results show mold, manufacturer, and flight numbers so similarly named molds are distinguishable. Reuse the active
cached catalog and personal custom library; typing does not make network requests.

After picking a result, show its name/manufacturer, a compact flight-number summary, color swatches, a **More details**
expander, and a fixed **Add to bag** save action. Color is optional and starts unset. Changing a picked name clears
its match state; it must not silently attach a different mold's numbers to a new name.

The destination defaults to **Bag** from the Bag view and **Collection only** from All discs. A visible two-choice
control changes it before save; the primary action reads **Add to bag** or **Add to collection** accordingly. Adding
to Bag always also adds to the collection. These are physical discs: adding the same mold twice creates two records,
without a blocking duplicate warning.

**More details** contains manufacturer, plastic, weight, editable flight numbers, notes/use, throw style, stability
adjustment, role, wear, custom color, and the existing optional save-to-personal-library behavior. Keep all fields and
their meaning. Do not introduce required plastic, weight, color, or catalog setup.

Manual entry remains first class. A typed nonempty name can be saved without a catalog or a result selection.
Show the existing fallback flight numbers with a short **Default numbers — edit** cue when there is no catalog match;
never present them as looked-up data. Editing opens More details. Changing the underlying representation of unknown
flight numbers is a separate model change and is not part of this pass.

**Save behavior:** Add saves once and closes, returning to the list. Add a secondary **Save & add another** action
for entering several discs. It saves to the same destination, clears the previous disc's fields and color, and
refocuses search. Keep this action in the sheet footer, not another preference or confirmation dialog. Disable both
save actions while the write is pending; show success only after it succeeds. On failure keep the draft and show a
retryable error in the sheet. Cancel adds nothing.

If no catalog is active, show one quiet line: **Type a name, or set up a catalog for autofill**. Catalog setup is an
explicit link to the existing Settings section; it never starts a download. Returning without completing setup must
leave the typed draft available. Existing Try Discs attribution stays correct wherever its data is surfaced.

### 2. Bag and All discs: clear scopes, fewer competing controls

Keep two views, labeled **Bag (count)** and **All discs (count)**. All discs includes the bag. This revises the
2026-12-15 suggestion to stack “In my bag / Everything else” into one list: separate views keep a large archive from
crowding the daily bag and preserve the existing pagination and Field view rules.

The opening screen has a short title/count header with **+ Add disc** and the existing overflow, the scope switch,
and one search row with a Filters/sort button. Add is a visible labeled action near the top, not an unlabeled floating
button covering the list. Remove the separate full-width Add row above the discs. Keep search visible.

- Search applies to the selected scope. In Bag, label it **Search bag**; in All discs, **Search all discs**.
- Keep the query when switching scopes; display a clear reset affordance whenever search or filters narrow the list.
  Keep filters collapsed and show an active count. Empty results must not look like lost data.
- Make the list the default. Put **Field view** in the existing overflow; Field remains limited to Bag under its
  existing size rules. Returning from it restores the same search and scope.
- Preserve sort options, custom ordering, pagination, CSV/import/export, report, and bulk selection. Expose **Select
  discs** in the overflow as well as long press; do not require discovering a gesture for bulk actions.
- Existing empty collection: one clear Add action, with Import CSV secondary. Empty bag with an existing collection:
  **Choose from all discs** plus Add, explaining that removing from Bag does not delete a disc.

### 3. Compact owned-disc rows

Replace the default tall cards with rows designed for identifying physical discs:

- Left: color swatch (a neutral outline when unset).
- Main: mold name, then manufacturer and optional plastic/weight on a smaller second line.
- Flight numbers: one compact `speed / glide / turn / fade` group, labeled accessibly.
- Right: a clearly labeled **In bag** toggle with a selected state. In Bag it removes membership; in All discs it
  toggles either way. Membership changes persist immediately. Removing from Bag offers Undo so the disappearing row
  is recoverable without searching All discs. Deletion stays a separate confirmed action.

No flight thumbnail, repeated type/stability badges, notes preview, or “plastic / weight unknown” filler on each row.
Tap the main row to open the existing editor, reorganized with name/color and optional plastic/weight first and
advanced fields behind More details. Existing populated advanced values have a visible **More details · saved values**
cue and must survive an edit without opening the section. Provide **View flight** inside that sheet using the existing
flight-detail modal; preserve its opt-in reference-image behavior. Row bag taps must never open the editor.

Long names wrap, rows grow with text size, and every action has at least a 48dp touch target. Color is supported by
text and controls, not used as the only way to identify a disc. Distinguish duplicate molds by plastic/weight when
available; do not invent required nicknames or new fields.

### Delivery order and gates

| Slice | Changes | Exit condition |
| --- | --- | --- |
| A — shorter add flow | Reorganize add sheet, destination, manual path, repeated entry, write/error handling | Add a catalog disc and a manual disc into the intended destination, restart, and find both there |
| B — easier browsing | Compact rows, revised header/scopes, editor organization, Field action, membership Undo | Find and pack discs without opening an editor; all existing secondary actions remain reachable |
| C — beta evaluation | Publish with the existing beta script and committed official version unchanged | Logan tries adding a few real discs and reviewing a bag; record what helped and what still feels slow |

A and B form one coherent first beta; do not hold them behind a global redesign. C determines the next iteration.
No official version bump or release tag is implied by this scope.

### Acceptance criteria, fixed before implementation

1. With a cached catalog, add a known mold in **four taps plus typing**: Add → result → color → Add to bag. Skipping
   color takes three. No form scrolling or trip to All discs is needed. A destination change adds one tap.
2. Without a catalog, add a typed mold in **two taps plus typing**: Add → save. Default-number disclosure is visible,
   and no network request or catalog setup is required.
3. Repeated entry needs no reopening: Save & add another clears fields only after the previous disc is persisted.
   An explicit close returns to the list with all successfully saved discs present.
4. At default font size on a Pixel 7-sized portrait viewport, aim for **at least eight complete rows visible** with
   navigation and controls present. A 15-disc bag should take roughly two screens, not be forced onto one screen
   with tiny controls. At raised font scale, readability wins over this density target.
5. Bag ↔ All discs takes one tap. Moving one owned disc in/out takes one tap, persists after restart, and never
   deletes it. Undo restores the exact same disc ID, not a duplicate.
6. A 200-disc collection retains pagination/virtualization and can be searched without rendering every flight arc.
7. A populated disc edited only for name or color retains all other values, bag membership, and ordering. Full backup
   and CSV semantics remain compatible; no schema migration is expected.
8. With keyboard open and with large system text, search, destination, save, and close remain reachable without
   clipping. Screen-reader labels identify the disc and bag toggle state. Test a long mold name and two copies of it.
9. Save failure leaves a recoverable draft. Rapid double-tap on save produces one disc. Active search/filters have a
   visible clear action, including after adding a disc which does not match the current filter.

Implementation validation: typecheck and relevant existing tests, focused interaction coverage for destination and
repeated saves where the project harness supports it, then a real-device beta check of these flows. Check backup/CSV
preservation using representative existing discs. Do not claim “2–3× easier” from tap counts alone; ask whether Logan
can add and recognize real discs with materially less effort after trying the beta.

### Implementation record — 2026-12-17

Logan asked to start the plan. First implementation covers slices A/B: quick add, explicit destination, repeated
entry, write-failure recovery, compact rows, Bag/All discs, membership Undo, visible bulk selection, catalog setup
navigation with draft retention, and flight detail from the editor. Existing fields and persisted formats are kept.
Large collections reveal the new disc's sorted page; the new scopes/destination controls wrap at raised text size.

Validation completed 2026-12-17:

- TypeScript clean; all 423 existing Jest tests passed. Android Metro bundle generated successfully.
- Native x86_64 debug build succeeded (JDK 21). Installed on an isolated API 35 AOSP emulator with Pixel 7 profile,
  1080×2400 display at 420dpi. No connected physical phone was available.
- Manual entry saved into Bag; Save & add another persisted and reset; local-library autofill supplied correct
  numbers; color and destination persisted after restart.
- Seeded 200 owned discs, including a 15-disc bag. Pagination remained active for All discs. Final compact layout
  displays eight complete rows at normal font size, with the next row partly visible. Add reveals its sorted page.
- Injected SQLite insert failure: draft and error remained visible; correcting the name allowed a successful retry.
  A rapid double tap produced exactly one collection-only record. Failed/cancelled drafts produced no owned record.
- Editing only color preserved plastic, weight, notes, use, stability adjustment, role, wear, membership and order;
  verified directly in SQLite. Undo restored the same disc ID and persisted after restart.
- Catalog setup landed at the catalog section and returning retained the typed draft. Flight preview/Android Back
  retained an unsaved edit; cancelling it did not change the stored disc.
- At 1.5× system text with keyboard open, the Add sheet's save/cancel footer remained visible and reachable.

Attempt → fix → outcome:

| Finding | Fix | Outcome |
| --- | --- | --- |
| Save footer under Android navigation bar | Apply safe-area bottom inset to the sheet | Footer above nav bar, including with IME open |
| Autofocus before modal attachment didn't open IME reliably | Focus on modal show; refocus after repeated saves | Keyboard opens on Add |
| Third line per row left eighth row clipped | Place flight numbers alongside mold; keep metadata second | Eight complete normal-size rows |
| Deep collection offset carried into Bag | Reset page/offset on scope/filter/sort changes | Bag returns to its beginning |

The native checks used only disposable emulator data; local scripts, build logs and screenshots are in gitignored
`.codex-work/`. Its software renderer intermittently dropped frames/exited; successful interaction and persistence
checks were repeated after restart. These runs are functional checks, not a phone performance verdict.

**Still pending (slice C; held at Logan's request 2026-12-17, “no beta yet”):** when resumed, build/publish a beta
through the existing beta flow and have Logan try adding real discs
and reviewing their bag. No beta/release tag was created and the committed official version is unchanged. A physical
phone trial and TalkBack check remain outstanding. Full backup/CSV automated tests pass; no new persisted fields or
schema changes were introduced. No “2–3× easier” usability claim is made from emulator tap counts.

### History of this scope

- 2026-12-15: initial proposals included a unified two-section list, a floating Add button, and fitting 15 discs on one
  screen. **Superseded on 2026-12-17** by separate Bag/All discs views, a labeled header Add action, and a practical
  eight-row target; these preserve archive navigation and readable touch targets. The initial approximate nine-action
  baseline was not measured and is not a verified benchmark.
- 2026-12-17: Logan reaffirmed ease of use and requested this scope. Detailed UI choices above are recommendations,
  not a record of device testing or approval of an implementation.

## Flight visualizer and better model — implementation on dev

Logan asked to scope 3D, better flight behavior, and the visualizer on 2026-12-17. The detailed scope is
[`flight-visualizer-scope.md`](flight-visualizer-scope.md): current-model playback/comparison, then a 3D preview
using the existing simulator's height/time data, with better flight modeling gated separately by evidence.
Logan also confirmed inclusion of engine preparation, better release inputs, broader aerodynamic profiles, and later
physics extensions in that flight workstream on 2026-12-17. Playback/comparison, the native GPU 3D scene, trajectory
adapters and explicit physical release controls are implemented. Validation and remaining gates are recorded in
that scope. No replacement model has been promoted to default; no beta is published at Logan's request.

The original 2026-12-15 ideas are retained there: animated lines, top/side views, two-disc overlays, a possible
landing envelope, movable 3D camera, and development-time AI research producing offline formulas. The landing-envelope
idea is conditional on supportable uncertainty or explicit input-variation semantics; the legacy curve has no measured
height. The current model stays the default until a separately validated candidate earns a switch.

## More future ideas Logan liked (2026-12-15)

Just ideas, not ranked or scheduled. Notes are Claude's.

- **"If found, call me" generator and print.** Name and number entered once, out comes a printable label or QR code for
  the discs. Can be made on the phone, offline; the number never leaves it.
- **Photos of each disc.** Picking an existing photo needs no permission. To settle: photo size in backups, and stripping
  location data.
- **"What am I missing?"** One line on the bag naming a gap, e.g. nothing understable between 7 and 9 speed.
