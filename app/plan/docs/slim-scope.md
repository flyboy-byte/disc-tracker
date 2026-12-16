# Slimming the app down: scope (2026-12-15)

Status (2026-12-15): **direction set, nothing picked or built.** Work goes on `dev`.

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

This comes before the feature ideas. Design below is PROPOSED by Claude, not yet approved, not built.

### Today, from reading the code

Adding one disc to today's bag, about 9 actions: tap Add, tap the Mold field (Manufacturer is first), type, tap a
suggestion, scroll past about ten fields to Color at the very bottom, tap a color, tap Add, switch to Collection, find the
disc and tap "In bag". The form closes after each disc. Before the first disc card there is a scope switch, a search box,
a filters row and the Add button.

### Proposed

1. **Add sheet:** opens with the keyboard up in one search box. Tap a result, tap a color, tap "Add to bag" (or "Just
   collection"). Stays open for the next disc. Plastic, weight, numbers, notes and the rest behind "More details".
2. **One list instead of two tabs:** "In my bag" on top, "Everything else" below, one search over both. A toggle on each
   row moves a disc in or out of the bag without opening anything.
3. **Compact rows:** color, mold, flight numbers on one line so a whole bag fits on one screen. Tap for the full card.
4. **Controls out of the way:** filters and sort behind one icon; Add as a floating + button.

### Done when

- Add a known disc to the bag: 4 taps or fewer plus typing (about 9 today).
- A 15-disc bag is readable on opening the app with little or no scrolling.
- Existing discs, backups and CSV unchanged.

Depends on a disc catalog for the search results: none ships with the app, so with no catalog downloaded the sheet must
still add a typed name in one step and offer the download.

## Future idea: the flight model

Logan, 2026-12-15: "i would target the flight model with maybe more visual stuff and use leading ai reasoning to get really
good flight data". Later the same day: "these are just ideas im adding to future feature scope". Not ranked or scheduled. Details below are PROPOSED by Claude.

**Visuals** (can start on the current model):

1. The disc animates along its line: out, turn, fade.
2. Top view plus side view, so height is visible.
3. Two discs overlaid on one field ("Teebird or Leopard here?").
4. A landing zone in place of one exact dot.

**Better flight data.** Read as: a frontier model does the research and model-building at development time. The app gets
plain formulas; no AI, network or account at runtime.

1. Write down what a good flight must do (published aerodynamics, known behavior per disc class) as tests, before tuning.
2. Build it as `physicsV2.ts` beside the current port (the parked Physics V2 track, `PORT_PLAN.md`). The current model
   stays the default until V2 is clearly better.
3. Check it against the shotshaper sim where that has data (drivers only) and against real throws for putters and mids.
4. Show both arcs side by side in a beta before switching anything.

Limit: flight numbers are manufacturer ratings and there is no measured dataset for most molds. A model can get the shapes
much more believable; "accurate" needs real throws.
5. Basic 3D rendering of the flight, with depth and maybe a movable 3D camera (Logan's idea, 2026-12-15, "just ideas").

## More future ideas Logan liked (2026-12-15)

Just ideas, not ranked or scheduled. Notes are Claude's.

- **"If found, call me" generator and print.** Name and number entered once, out comes a printable label or QR code for
  the discs. Can be made on the phone, offline; the number never leaves it.
- **Photos of each disc.** Picking an existing photo needs no permission. To settle: photo size in backups, and stripping
  location data.
- **"What am I missing?"** One line on the bag naming a gap, e.g. nothing understable between 7 and 9 speed.
