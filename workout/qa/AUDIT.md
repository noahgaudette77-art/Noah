# Reality pass — audit

Sources: your 12 phone-screenshot defects (marked **U1–U12**), `qa/audit.mjs` on the `pre-reality` build (63 captures:
21 screens/states × 375/390/430), and a screen-by-screen read of the captures in `qa/before/`.
P0 = broken or hides information. P1 = clearly below shipped-product quality. P2 = polish.

## P0 — broken, hides or misstates information

| # | Defect | Where | Evidence |
|---|---|---|---|
| U1 | Floating orange "Back to session" bar covers content and duplicates Today's main button | every tab during a session | Week Saturday row hidden (`390-week-active`), Progress axis and posters |
| U2 | Last content hidden under the tab bar | Progress (12 months), Today | audit `underbar` on progress-12m at all sizes |
| U3 | Key info truncated with an ellipsis: duration lost in Week rows | Week (all states, all sizes) | audit `clip` ×6 per Week capture |
| U4 | Progress chart: "—" and legend for empty series; last y tick cut; path labels collide; posters cropped with no affordance | Progress | captures; "COMING" cut on every size |
| U5 | "0.0K LB LIFTED" and ad-hoc number formatting | History header, Summary, Week card | `390-history-empty` |
| A1 | Horizontal overflow: the long day title ("CONDITIONING") pushes the page wider than the screen | Today on conditioning days | audit `overflow` at 375/390/430 |
| A2 | Horizontal overflow: the COMPLETE stamp pushes the summary wider than the screen | Summary at 375 and 390 | audit `overflow` 411 px |
| A3 | Active session: cue lines end up hidden behind the pinned Log bar | Session | audit `underbar` (874 > 724) |
| A4 | Extreme weigh-in (9,999 lb) shows "1226.4 lb of fat" and "Now 88.2%" | Progress | `390-progress-extremes`; the calculation is frozen, so the display must guard against absurd input |

## P1 — below shipped quality

| # | Defect | Fix |
|---|---|---|
| U6 | Six type families/treatments on one screen (script logo, typewriter, 3D offset display, italic stencil, rounded sans, tracked caps) | One type system, 6 styles; 3D offset only on the one hero per screen |
| U7 | Every card has the same stripe edge, shadow and gloss; buttons have ribbed gloss | One card surface with a single-weight accent edge where it carries meaning; clean button states |
| U8 | The same fact appears twice: "Starts Monday…" and "Day one is Nov 30…"; the Next milestone card on Today and Progress | One source per fact; Today links to Progress |
| U9 | Template empty states (icon in a square, headline, sentence, button) | Purposeful first-run states: History, Progress, Week |
| U10 | Text directly on the photo at weak contrast ("Stop every set…", the Day-one line) | Put it on a surface |
| U11 | Scrolled Today: big title collides with its subtitle (fixed by removing scroll transforms; no compact title yet) | Large title → compact title bar (HIG) |
| U12 | Gimmick copy: "TEMPO IRON ROOM PRESENTS", "TRAINING LOG · TEMPO IRON ROOM · 1974", "TIME CARD · TEMPO IRON ROOM", "IRON ROOM · EST. 1986", "BREATHE. SHAKE IT OUT." | Plain microcopy |
| A5 | The script wordmark ("Tempo Iron Room") reads as decoration, not a brand | Clean wordmark in the display face |
| A6 | Stat strip of four look-alike Dymo chips under the title (streak, lift, walk, sets) competes with the hero | One quiet meta line |
| A7 | History renders as an aged-paper ledger: low density, decorative | List rows on the standard card |
| A8 | Week: three stacked meta lines (eyebrow, title, 52-segment progress bar) before any content | Large title + one subtitle; segment bar removed (week n/52 says it) |
| A9 | Session screen: form card tilted with masking tape above the steppers; logging is below the fold at 375 | Previous-set values beside the steppers; one-tap complete within reach |
| A10 | Rest: split-flap with "−15 s / +15 s" chips, "Up next" as a taped print | Large timer, ring, one row for next exercise |
| A11 | Settings: long chatty paragraphs; "Pick a date" is a label pretending to be a button | Grouped list rows (HIG Settings pattern) |
| A12 | No visible app version; stale builds possible | Version in Settings and an update toast |
| A13 | No error boundary: a render error blanks the app | Designed fallback |

## P2 — polish

| # | Defect |
|---|---|
| A14 | Touch-target hit areas are expanded with invisible pseudo-elements; real 44 px boxes are better |
| A15 | Cold open plays on first launch each day: a 2.8 s delay before a training app is usable |
| A16 | Chalk tally, punch card and dial are novelty widgets that duplicate the week summary |
| A17 | Mixed icon weights (bold, fill) |
| A18 | Overscroll reveals the soot body color correctly, but the bottom bar gradient fades over content |
