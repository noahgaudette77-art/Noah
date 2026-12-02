# CLAUDE.md

The owner's workout app, **N/G12 Iron Room**, lives in `workout/` (React 18 + Vite + TypeScript + Tailwind PWA).
It is served by GitHub Pages from `docs/` on branch `claude/workout-app-exercise-demos-35cf5n`
(`cd workout && npm run deploy:pages` rebuilds `docs/`). Live: https://noahgaudette77-art.github.io/Noah/

These rules are the owner's standing instructions. Follow them every time.

## Data safety (hard rules)

- Never delete, reset or overwrite the owner's progress, logs, history, PRs, body measurements or settings.
  Never clear storage (`localStorage`, the `tempo.v1` key, the cloud backup KV). No destructive migrations.
- No destructive git commands (no `reset --hard`, force-push, `clean -fd`, history rewrites, branch deletes).
- Any storage or schema change must be **additive and backward compatible**: new optional fields with defaults,
  never renamed or removed keys. `parseState` in `workout/src/logic/storage.ts` must keep reading every older
  backup. Internal keys keep their old names (`tempo.v1`, `tempo.*`) even though the app was renamed.
- Before touching data or its schema, back it up first: copy each `<id>:latest` value in the backup Worker's KV
  (namespace `3d9516c6394c448eb6b2a46c88aa397d`) to a `snapshot-<date>:<id>` key with no expiry, and keep a copy
  outside the repo. Never commit the owner's data to git.
- Work on a branch and commit in small steps.

## Workout import (every time the owner sends a new workout)

- Match each exercise to the existing library (`workout/src/data/program.ts`, `EXERCISES`) by name. Reuse the
  existing entry, its id and its MuscleWiki mapping whenever it matches.
- If an exercise or its MuscleWiki demo is not in the app yet, look it up with the MuscleWiki API using the
  `MUSCLEWIKI_API_KEY` environment variable and add it: a new `EXERCISES` entry and its id mapping in
  `workout/src/data/musclewiki.ts`. Never put a key in code or in the repo.
  MuscleWiki's terms do not allow hosting their video files, so "adding the video" means adding the mapping:
  demos stream at runtime through the token Worker (`workout/server/mw-worker`), never downloaded into the repo.
- Archive the old program, don't delete it: keep its days and exercises in the code under an archive, and make
  the new program the active one. History stays linked by exercise id, so old sessions keep their names and stats.
- Never remove an existing exercise or demo mapping.

## Checks before shipping

`cd workout && npx tsc --noEmit -p . && npx vitest run && npm run build && node qa/audit.mjs`
