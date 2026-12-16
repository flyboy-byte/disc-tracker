# Ideas from the nbeck91 fork: scope (2026-12-15)

Status (2026-12-15): **scoped only, nothing built.** Work goes on `dev`. Logan: "those are decent. wer only scoping items".

Source: [nbeck91/disc-tracker-web](https://github.com/nbeck91/disc-tracker-web), a web-only fork from `9df8c90`, work dated
2026-09-22, GPL-3.0 like this repo. Read, not run. Cherry-pick or credit them when porting. `main` had no website code
changes between the fork point and 2026-12-15.

Items are independent; any order.

## 1. Two-color discs (app and website)

An optional second color; the card's color stripe splits top/bottom.

- Fork: `e6a10fa`, corner and stacking fixes in `b20ee4f` and `0dfe5e9` (take the final rendering, not the first try).
- Website: `color2` column in `app.py`, `/api/data` both directions, `templates/index.html`.
- App (the fork has nothing for this): migration in `src/db/migrations.ts`, `src/db/db.ts`, `src/utils/disc.ts`,
  `DiscFormModal`, `DiscCard`, `FieldView`, `BagReportModal`, `src/utils/backup.ts` and `src/utils/csv.ts`.
- Done when: old backups and CSVs still import, and `color2` survives backup/restore and CSV round trips.
- Touches the scanner's color fill (`disc-scanner-scope.md`, S2): that would fill the first color only.

## 2. The app's Disc Suggest on the website

The website still has the old 12-scenario scoring. The fork ports the app's model, with skill level, throw style and a buy mode.

- Fork: `96a09ea`, `static/suggestScore.js` and `templates/discsuggestion.html`. That commit bundles several features; split it.
- Also needs: `skill` / `throw_style` columns and `/api/suggestprefs`. Buy mode can be a separate step.
- Done when: the website port passes the same cases as `app/src/utils/suggestScore.test.ts` (ideally a shared fixture, like
  `fixtures/flight-arc-vectors.json`). The fork says they checked it against the app's tests; not verified here.

## 3. List view (website)

Desktop view with one disc per row, chosen from a Cards / List / Field dropdown.

- Fork: `8fbe143`, `templates/index.html`. Depends a little on how item 1 renders the stripe.
- Done when: drag to reorder works in List, the choice survives a reload, Playwright passes.

## 4. Maybe

- One "Import / Export" menu instead of four buttons (part of `b20ee4f`; the Playwright selectors change, see `62caabd`).
- Personal custom-disc library and a "Back up everything" button on the website (parts of `96a09ea`).

## Not taking

- The custom catalog URL proxy (part of `96a09ea`). A server that fetches user-typed URLs needs a stronger guard than
  this has; not wanted as is.
- Docker/gunicorn/GHCR, the `0.0.0.0` bind, removing the Android app, the Bag to Inventory rename: specific to their setup.
