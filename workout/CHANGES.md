# Reality pass — changes

Branch `reality-pass`, from tag `pre-reality`. Each line names its defect from `qa/AUDIT.md`. The work landed as one
commit on top of the baseline (`4f3fe06`). The sections below group it by area and name the files, so any one
change can be reverted by restoring those files from `pre-reality`. Screens build on the design-system files.

Frozen and untouched (proved by `node polish/freeze.mjs check`):
- the colour palette (no new colour literal, no new painted colour);
- the zone photographs, poster art and every asset file;
- the demo videos, the MuscleWiki player (`src/demo`) and the Worker;
- the workouts, program data, calculations and the `tempo.v1` schema (`src/data`, `src/logic`: no diff).

## Design system (U6, U7, A5, A14, A17)

| Change | Notes |
|---|---|
| Tokens in code | 4/8 pt spacing, 3 radii, 3 elevations, surfaces, motion durations, docked-bar heights (`:root`); Tailwind radius `s/m/l`. |
| One type system, six styles | Hero, Title, Numeral, Body, Caption, Label (`.t-*`), in `rem`, so the user's text size scales them. `text-xs/sm/base/lg/xl` now map onto Body and Caption. The 3D offset (`.retro`) appears only on each screen's hero. |
| Wordmark | TEMPO in the display face beside the small sun. The brush script remains only inside the frozen demo player. |
| One card | Flat surface, one radius, one elevation. The four-stripe band on every card is gone; a single 3 px accent edge remains only for day types. |
| Buttons | Primary / secondary / tertiary / danger with default, pressed, disabled and loading states. The sunset fill is kept but flat: no ribbed stripes, bevel, glow or text shadow. Press bloom removed. |
| New components | ListRow, Chip, SegmentedControl, Sheet (grabber, two detents, drag to dismiss), Toast, EmptyState, ChartFrame, ErrorBoundary. |
| Deleted one-offs | Dymo chips (outside the player), split-flap clock, punch card, chalk tally, scale dial, ledger paper, rivets, tack-in, unroll, plate sheen, ink line, type-in, stencil and wallpaint lettering, misprint, count-up, the 3D rest dumbbell, camera shake. Their CSS is removed too. The player's paper card and Dymo label styles are kept byte-for-byte. |
| Number formatter | `src/lib/format.ts` (`fmtLb`: 0 → "0 lb", 1,250 → "1,250 lb", 12,400 → "12.4k lb"; also counts, minutes, body weight, deltas, sets), with 11 unit tests. It replaces every ad-hoc `toFixed`/`/1000` on screen (U5). |

## Shell and native feel (U1, U2, U11, A12, A13, A15, A18)

| Change | Notes |
|---|---|
| Session bar | The floating orange "Back to session" pill is replaced by a bar docked directly above the tab bar: title, live timer, sets, Resume. It is hidden on Today, and the page inset grows by its height. |
| Tab bar | Docked, full width, solid, hairline on top. The rubber texture, lamp pool and gradient fade are gone. Labels use the Caption style. |
| Bottom insets | `main` padding = docked bars + safe area + 32 px, so the last content always clears the bars (audit `underbar`: 0). |
| Large → compact title | An IntersectionObserver fades in a 44 pt compact bar; nothing is linked to the scroll position. |
| Swipe back | Edge swipe on pushed pages (day, exercise, settings, summary). |
| Scroll restore | Each tab remembers its scroll position; pushed pages open at the top. |
| Session survives reloads | The rest timer now survives a reload or a tab switch (session storage); the session itself already did. |
| Keyboard | `interactive-widget=resizes-content`; sheets scroll a focused field into view. |
| No text selection or callout on UI | Inputs stay selectable. The root background is soot, so overscroll is never white. |
| Cold open removed | The 2.8 s daily intro delayed a training app; the app now opens straight to Today. |
| Updates | The service worker now asks first: an "Update" toast. If the update is still waiting when the app goes to the background with no session running, it applies itself. Settings › About shows the version (package version, commit, build date) and "Check for updates". |
| Error boundary | A designed fallback per route: Reload, or Go to Today. |

## Screens

| Screen | Change |
|---|---|
| Today | Hero = the day's name, fitted to its longest word, so CONDITIONING no longer overflows (A1). One line says where you are (or when Day 1 is); the "Day one is …" duplicate is gone (U8). The four Dymo chips became one quiet meta line (A6). Start is the one primary button. The session list uses list rows, and the plan notes moved onto the card (U10). The week summary is one compact card linking to Week. The Next milestone card was removed (it lives on Progress, U8). Habits: no script lettering; the 4/4 moment, ring colours, strike and streaks are kept. |
| Week | Hero WEEK n with one subtitle; the 52-segment bar is gone (A8). Rows: accent edge, title and subtitle that wrap, duration as its own always-visible element, Today/Done/Missed chips (U3). First-run state "Your first week" (U9). The weekly-rhythm copy now names the real weekdays from your Day 1 (it said Wednesday and Saturday whatever Day 1 was). The review appears here only for weeks that are over. |
| Progress | The chart draws, and the legend lists, only series with data; the y-axis has headroom, so the top tick is no longer cut (U4). Range is a segmented control. First-run empty state with the weigh-in card beside it (U9). Impossible weigh-ins (outside 80–600 lb, e.g. 9,999) are flagged as a typo, excluded from the trend and checkpoints, and shown in the table (A4). Path labels no longer collide: only percentages sit on the line, and dates and weights moved to the plates beneath (U4). Next milestone, path and plates merged into one card (U8). Posters: a carousel with a peek, snap and a page indicator; no scroll-linked 3D tilt, no unroll, no "Tempo iron room presents" (U4, U12). Scale dial removed (A16). |
| History | Aged-paper ledger replaced by list rows grouped by month; a row opens the summary (A7). The header uses the formatter ("40.6k lb lifted", never "0.0K", U5). Purposeful first-run state (U9). "Training log · Tempo iron room · 1974" removed (U12). |
| Settings | Grouped list rows: Program (Day 1, Make today Day 1, Start over), Look, Sound and haptics, Exercise demos, Your data, About (version, updates, credits). "Pick a date" is now a real row that opens the date picker (A11). Copy shortened. Messages are toasts. |
| Session | Strong/Hevy-style logging (A9): a current-set card with large steppers and "Last time 35 × 10", a set table (Set, Last time, Today, a check), and a docked one-tap "Complete set · 35 × 10"; the tempo guide is now the secondary button. The stamp, shake and masking-tape form card were removed. The docked bar's height is in the page inset (A3). |
| Rest | One ring with a large live countdown (the hero), ±15 s, a reps-left segmented control, one Up next card, Start next set (A10). Split-flap, taped print, 3D dumbbell and "Breathe. Shake it out." removed (U12). |
| Summary | The COMPLETE stamp no longer pushes the page sideways: it was removed (A2). Totals sit in one grid via the formatter; new bests and next time are list rows; saving the card shows a loading state and a toast. |
| Exercise | Muscles as chips; priority cues, steps and the common mistake merged into one card. |
| PR | One card with the value; no fall, no stamp, no shake. The sound and the pulse are kept. |
| Cardio | Timer ring, segment, controls, then a Setup card. The taped machine card is gone. |

## Copy (same meaning, shorter, sentence case, no emoji)

- "Starts Monday, Nov 30 · in 2 days" plus "Day one is Nov 30. You can run it early…" → "Day 1 is Monday, Nov 30, in 2 days" plus "You can run it early to learn the movements."
- "Back to your session" → "Resume your session". "Back to session" → "Resume" (the session bar).
- "Log set without the timer" / "Done · log 10 reps" → "Complete set · 35 × 10".
- "I'm ready" → "Start next set". "How many more reps could you have done?" → "Reps you had left in that set".
- "Nothing logged yet" (History) → "Your training log", with what it holds.
- "Scale weight, lb" + "7-day average" → "Scale weight, 7-day average".
- "Sunday review · week of …" → "Week of … in review".
- Removed: "Tempo iron room presents", "Training log · Tempo iron room · 1974", "Iron room · est. 1986", "Breathe. Shake it out.", "Swipe or use arrow keys", "faded needle: 7-day average".
- Settings detail lines shortened (for example, Clean mode: "Plain surfaces, no grain or texture").

## QA

- `qa/fixtures.mjs`: empty, first run, mid-program, 12 months, an active session, extreme values (9,999).
- `qa/audit.mjs` fails on: clipped text, horizontal overflow, content under a docked bar, targets under 44 px, contrast under AA (solid backgrounds), **text over the photo measured from pixels**, **more than six text styles**, console errors, CLS. Closed `<details>` content counts as hidden.
- `polish/freeze.mjs`: reality-pass rules (removals allowed, nothing new; copy and type checks replaced by this file and the audit).
- `polish/capture.mjs` and `polish/motion-check.mjs`: selectors updated for the new screens.
