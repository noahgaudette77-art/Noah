# POLISH — audit and plan

Scope: craft only. Everything in `FREEZE.md` stays exactly as it is; `node polish/freeze.mjs check` proves it.
Ranked by how much each item makes the app feel machine-made, highest first. Status is filled in as work lands.

## Ranked tells and fixes

| # | Tell found | Fix | Files |
|---|---|---|---|
| 1 | **Every route enters the same way**: fade + 12 px rise + 0.995 scale, and the old page must fully exit (160 ms, `mode="wait"`) before the new one starts. Tabs, drill-ins and the workout all feel identical, and Start→Workout has ~160 ms of dead air. | Route-aware choreography from one token set. Tabs: 180 ms crossfade, no movement. Drill-in (exercise, day, summary, settings): 24 px push from the right, decelerate; back reverses. Start→Workout: the session sheet rises from the Start button. Old page leaves in ≤120 ms in parallel (`popLayout`), never blocking. | `src/App.tsx`, `src/lib/motion.ts`, `src/lib/router.ts` |
| 2 | **Ad-hoc easing and springs everywhere**: 25+ hand-tuned values; several underdamped (print drop ζ≈0.49, stamp ζ≈0.56 ≈12 % overshoot, habit check ζ≈0.49, PR card ζ≈0.52, scale needle ζ≈0.57, flap fold overshoots 25 %). Reads as "bouncy template". | `lib/motion.ts` tokens: standard (0.2,0,0,1), decelerate (0.05,0.7,0.1,1), accelerate (0.3,0,0.8,0.15); durations 100–250 / 250–400 / 400–600 / ≤900 ms; springs `firm` ζ≈0.9, `soft` ζ≈0.85, `impact` ζ≈0.72 (≤4 % overshoot, stamps only). Every motion uses a token. | `src/lib/motion.ts`, all motion call sites, `tailwind.config.js` (ease names only), `index.css` (flap easing) |
| 3 | **Everything animates in on every mount**: every Print (form card, posters, ledger) drops and rotates in; the week list re-staggers on every visit. Nothing says what matters most. | Prints settle with a 4 px, 320 ms decelerate and no rotation wobble; staggers only on first visit per session; hero elements (Today title) lead, supporting cards follow. | `src/components/iron.tsx`, `src/screens/Week.tsx` |
| 4 | **Impact moments are out of sync**: set-done sound and haptic fire on tap while the Done stamp lands about 120 ms later; the PR stamp lands before its card settles. | The stamp has a 110 ms accelerate "fall", then an impact spring (≤4 % overshoot); sound and haptic fire at the moment of impact. The PR card settles first, then the stamp hits at 240 ms. The tap itself still registers instantly. | `src/components/iron.tsx`, `src/screens/Workout.tsx`, `src/workout/PRMoment.tsx` |
| 5 | **No pressed state on most controls**: only primary buttons react; secondary buttons, list rows, tabs, chips and steppers are dead to the touch. | One press language: 100 ms standard, scale 0.97 (rows 0.985), brightness 0.94. Applied by class to every interactive surface, never to video controls. | `src/styles/index.css`, `src/components/ui.tsx`, `Shell.tsx`, `DayView.tsx`, `Week.tsx` |
| 6 | **Room photo swaps can flash**: the new zone's photo fades in before it has decoded, so the blurred placeholder or a black frame shows through. | Decode the next photo first, keep the current one until it is ready, then crossfade 500 ms decelerate. | `src/room/RoomCanvas.tsx` |
| 7 | **25 touch targets under 44 px**: 6 workout progress segments (24 px tall), 3 chart range buttons (40 px), 15 weigh-in delete buttons (36 px), the musclewiki.com link (18 px). | Invisible hit-area extension (`.hit`), no visual change. | `index.css`, `Workout.tsx`, `Body.tsx`, `Settings.tsx` (class only) |
| 8 | **Numbers jitter while they change**: steppers, elapsed time, ring counts and count-ups use proportional figures. | `font-variant-numeric: tabular-nums` on changing numbers only (allowed rendering refinement; tiny glyph-advance changes logged in the pixel diff). | `index.css`, `ui.tsx`, `CountUp.tsx` |
| 9 | **Font flash on first load**: fonts use `font-display: swap` with no preload, so headings re-flow when the display face arrives. | Preload the two critical woff2 files from the built bundle (Big Shoulders, Instrument Sans). | `vite.config.ts` |
| 10 | **`min-h-screen` (100vh) on iOS** hides content under the toolbar on first paint. | `min-height: 100dvh` with a 100vh fallback. | `Shell.tsx` |
| 11 | **Audio clicks and uneven levels**: buffers start and stop hard; perceived levels differ between files. | At playback: 4 ms fade-in and 12 ms fade-out envelopes, and per-file loudness matching from each buffer's RMS (files untouched). | `src/lib/audio.ts` |
| 12 | **Split-flap fold overshoots** (bezier 1.25) and the bottom leaf "settle" pops in after 400 ms. | Top leaf: accelerate 200 ms; bottom leaf: decelerate 220 ms, no overshoot; settle at 420 ms. | `index.css` |
| 13 | **Scale needle wobbles ~11 %** before settling. | Well-damped needle (ζ≈0.85), slower because the dial is large. | `ScaleDial.tsx` |
| 14 | **4/4 habit moment**: ring pulses 14 % and the rays overshoot 15 %, which feels toy-like. | Pulse 6 %, rays 0.8→1.0 over 600 ms decelerate, one rotation pass. Keep the colours. | `Habits.tsx` |
| 15 | **Skeleton pulse** uses Tailwind's 2 s default, the same as every template. | A slower 1.6 s, low-contrast breathing on the same surface colour; calmer. | `index.css`, `ui.tsx` |
| 16 | **iOS launch shows a blank frame**: no `apple-touch-startup-image`. | Splash images for current iPhone sizes, generated from the existing app-icon art on the manifest background colour (`#0D0B09`). | `index.html`, `public/splash/*` (new files only) |
| 17 | **CountUp** uses a non-token ease and the same 1.1 s for every number. | Decelerate token; duration scales with the size of the number (600–900 ms). | `CountUp.tsx` |

## Seen but left alone (freeze list)

- **Identical card treatment and uniform `space-y-5` spacing.** Every card uses the same `lit band70` surface and gap. A product team would tighten spacing within groups and loosen it between them. Changing that changes layout and the look at rest, so it is frozen. Needs your approval.
- **The workout block swipe moves the video with the page.** This is motion around the player, not on it, so it is kept as is.
- **The video frame's own animations** (static, dropouts, tracking band) are frozen with the player.
- **Audio file normalisation with ffmpeg** would rewrite the files, which asset freeze 6 forbids. Done at playback instead (#11).
- **Shadows.** Already one light logic: warm light from above, inset top highlight and drop shadow below on `lit`, `ember` and `float`. Nothing needed changing.

## Wording ideas (not applied, need your approval)

| Where | Now | Suggestion | Why |
|---|---|---|---|
| History, empty | "Finish a session and every set lands here, with your new bests marked." | "Your sets land here once you finish a session." | Shorter, less brochure-like |
| Workout, no video | "The demo video arrives when the demo service is switched on." | "Demo video unavailable. The cues below cover the form." | States the fact and what to do |
| Today, before start | "Day one is Nov 30. You can run it early to learn the movements." | "Day 1 is Nov 30. Run it early to learn the moves." | Matches "Day 1" used in Settings |
| Settings, Day 1 card | "Back from a trip on a Saturday? Make that Saturday Day 1 and the week goes Saturday to Friday." | "Starting on another day? Set it here; weeks run from that weekday." | Less chatty |
| Summary, not found | "No such session" | "Session not found" | Plainer |
| Habits | "No streak yet" | "Start a streak today" | Positive, invites action |

## Status

All 17 items above are done. Measurements, freeze proof and the iPhone checklist are in `REPORT.md`.
