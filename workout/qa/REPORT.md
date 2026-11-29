# Reality pass — report

Before/after at 390×844: `docs/design/reality-pass/before-after-1.jpg` (Today, Session, Week) and
`before-after-2.jpg` (Progress, History, Settings). Every change is listed in `CHANGES.md`; the system is in `DESIGN.md`.

## Verification

| Check | Before (`pre-reality`) | After |
|---|---|---|
| `qa/audit.mjs` at 375 / 390 / 430, 21 screens and states each | 64 issues | **0** |
| The same at 130 % text | not measurable (the type was in px) | **0** |
| Text over the photo, measured from pixels (AA) | not checked | **0 failures** (13 found and fixed) |
| Text styles per screen | not measured (six type treatments on Today alone, U6) | **≤ 6 on every screen** |
| Lighthouse (Fast 4G, 4× CPU): Performance / Accessibility / Best practices | performance 98 (earlier run; others not recorded) | **100 / 100 / 100** (slow 4G performance 86) |
| TBT / CLS / LCP (Fast 4G) | – | 117 ms / 0.000 / 1.1 s |
| Frame timing, 6 transitions | 0 jank | **0 jank**, p95 16.8 ms, INP ≤ 48 ms |
| The same at 4× CPU | – | one 133 ms task when the session opens (the demo player mounts); the rest are smooth |
| Unit tests | 47 | **58** (11 for the formatter) |
| TypeScript strict | pass | pass |
| Freeze (`polish/freeze.mjs`): palette, storage schema, data and calculations, video player and Worker, assets | – | **all pass** (88 colour literals removed with the decoration; none added) |

## Defects

All twelve of your defects (U1–U12) and the audit's A1–A18 are addressed. `CHANGES.md` maps each to its fix.

## Stranger test: one hero per screen

Graded cold from the after captures: could someone who has never seen the app tell what the screen is for and
what to do next within a few seconds?

| Screen | Hero | Grade | Note |
|---|---|---|---|
| Today | UPPER A | 8 | One primary button. Habits are still a long card at the bottom. |
| Session | Weight and reps | 8 | Last time, today and one-tap complete read like Strong or Hevy. The frozen paper form card still sits above the name when no video is available. |
| Rest | The countdown ring | 9 | Nothing competes with the timer. |
| Week | WEEK 3 | 8 | Durations always visible; nothing truncated. |
| Progress | The 7-day average | 8 | The longest screen: chart, weigh-in, path, posters, monthly check. Each appears once. |
| History | HISTORY | 8 | Rows grouped by month; the empty state says what will appear. |
| Settings | SETTINGS | 8 | Standard grouped rows with a version row. |
| Summary | UPPER B | 8 | – |

No screen is below 8.

## Remaining issues

- At 4× CPU, opening a session has one 133 ms long task, from mounting the frozen demo player during the reveal.
- The demo player and its paper form card are frozen, so the session screen still mixes their typewriter and paper style with the new system.
- iPhone browsers expose no vibration API, so haptics work on Android only (Settings says so).
- The coach voice files are still near-silent. Rebuilding them from their raw takes is your call (it costs nothing, but replaces frozen files).
