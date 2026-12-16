# Handoff (written 2026-12-15 UTC, replace each time)

Branch `dev`. The plan is `disc-scanner-scope.md`; this file is the session's leftovers.

## Waiting on Logan

1. Try `v0.29.0-beta.1` on the phone ("Phone check for beta.1" in the scope doc). 0 downloads when written.
2. About 30 disc photos in `scan-photos/` (empty when written). They start S0.

## Next work that needs neither

- S1 quick add (not started). Ship it as `v0.29.0-beta.2` with `app/scripts/publish-beta.sh 0.29.0 2 --publish`.
- `post-merge-scope.md` 1.2 empty states and 1.3 Delete-all placement (not started).
- Scoped, not started: ideas from a web fork (two-color discs, Suggest on the website, list view) in `fork-ideas-scope.md`.
- Say so before publishing a beta: it goes onto Logan's real app and data.

## Last observed (2026-12-15 UTC)

- F-Droid: the 2026-12-12 build of 0.28.1 failed (R8 out of memory). Fix is
  [!62317](https://gitlab.com/fdroid/fdroiddata/-/merge_requests/62317): pipelines green, both APKs verify, open, no
  comments. Logan: "no need to watch"; check when asked. Details: `fdroid-submission.md`, "Build-server failure".
- beta.1 asset downloaded 3 times; no phone result reported. `scan-photos/` empty.

## Tool notes

- To re-run that check: in an empty folder put the upstream recipe in `metadata/`, add an empty `config.yml`
  (mode 600), `git init` and commit (it refuses a dirty or non-git folder), then
  `fdroid checkupdates -v com.disctracker.app`.
- The beta script clones `origin/dev` into `~/.cache/disc-tracker-beta/` (build about 12 min on this machine; the APK
  stays in `out/`).
- `fdroidserver` reads the latest 5 tags from any branch.

## Not done, needs an OK

- `post-merge-scope.md` Phase 2: Azeem message, self-hosted repo, website disc data, old APK assets.
