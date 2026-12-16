# Production and updates: scope (2026-12-15)

Status (2026-12-16 03:50 UTC): **scoping, nothing built.** Logan, 2026-12-15: "first we need to nail down production and
updates". This comes before the work in `slim-scope.md`.

## Where it stands

- Betas: working. `app/scripts/publish-beta.sh`, rules in `disc-scanner-scope.md`, "Test builds". beta.1 has no phone result yet.
- Official: `v0.28.1` is in fdroiddata but not listed. The recipe fix (!62317) is merged; no build run has included it yet.
- An official *update* has never been done since the merge. The steps exist only as prose
  (`fdroid-submission.md`, "Releasing after the merge").
- The self-hosted F-Droid repo still serves 0.25.0.

## To nail down (PROPOSED by Claude)

1. **0.28.1 live on F-Droid.** After a build run whose `fdroiddata.commitId` contains `dd93a687`: read logs 291 and 292,
   then check the listing. Gate: installs from the F-Droid app, over an existing install, with data intact.
2. **One release command**, like the beta script. Bump, build on the fork's F-Droid CI, sign that output, check the cert,
   verify it matches, then publish the GitHub release with both APKs (which creates the tag). It stops for Logan's yes
   before anything public.
3. **A release checklist**: tried as a beta on the phone, update over the old version keeps data, backup and restore work,
   changelog written, permissions unchanged.
4. **Prove it with a boring update.** First official update is 0.29.0 (codes 301/302) with little more than the first-run
   prompt fix already on `dev`. Gate: it reaches a phone through F-Droid with no MR. Big features come after that.
5. **Decide the other channels.** GitHub releases stays. Self-hosted repo: update it with each release, or retire it.

## Rules that already apply

- A `vX.Y.Z` tag is an official release. Betas keep the committed version unchanged.
- Same signing key always (`ff739cf5…837a`). Reference APKs are signed from F-Droid's own unsigned output.
- Nothing official ships without Logan's yes.
