# Tempo polish pass — final report

Branch `polish`, from tag `pre-polish` (053a8de). Five commits: baseline, audit, motion and transitions, craft,
verification. No paid API calls and no new dependencies.

## Before and after

| Area | Before | After | Files |
|---|---|---|---|
| Motion system | 25+ hand-tuned curves; several springs overshot 10–25 % | One token set: standard / decelerate / accelerate easing, 100–900 ms duration scale, damped springs. Only stamps overshoot, by ≤ 4 % (measured: 2.4 % squash) | `src/lib/motion.ts`, `index.css`, `tailwind.config.js` |
| Route transitions | Every route the same fade-up-scale; old page blocked the new one for 160 ms | Tabs: 180 ms crossfade. Details: 24 px push/pop. Session: grows out of the tapped Start button (clip-path reveal). Summary: rises. Old page fades in 100 ms in parallel. Reduced motion: crossfade only | `App.tsx` |
| Entering/leaving the session | Never animated: the transition container remounted when the nav disappeared | One shell tree with a `bare` mode, so these transitions now actually play | `Shell.tsx`, `App.tsx` |
| Room photo swaps | New photo faded in before it decoded, so the blur or a black frame showed through | Decode first, then a 500 ms decelerate crossfade over the old photo, which is removed only once covered | `room/RoomCanvas.tsx` |
| Set-done stamp | Sound and haptic fired at the tap; the stamp landed ~120 ms later with ~12 % bounce | 110 ms accelerating fall, ≤ 3 % squash, sound and haptic exactly at impact. The set is still logged instantly | `iron.tsx`, `Workout.tsx` |
| PR moment | Card bounced (ζ 0.52); stamp landed with it | Card settles (soft spring); the PR stamp hits 240 ms later | `PRMoment.tsx` |
| Split-flap timer | Bottom leaf overshot 25 % | Accelerate fold, decelerate drop, no overshoot | `index.css` |
| Scale needle | ~11 % wobble | Heavy, well-damped sweep (ζ 0.88) | `ScaleDial.tsx` |
| Prints, week list | Every print dropped and wobbled in; the week re-staggered on every visit | Prints settle 4 px; week staggers once per session (40 ms/row) | `iron.tsx`, `Week.tsx` |
| Habits 4/4 | 14 % pulse, 15 % ray overshoot, 120 ms stripe stagger | 6 % pulse, rays ease in, 40 ms stripe stagger | `Habits.tsx` |
| Countdown, sheet, rest, count-up, chalk, punch, cold open | Mixed curves | All on tokens. Rest rises from the Log button. Count-up length scales with the number (600–900 ms) | various |
| Press feedback | Only primary buttons reacted | One press language (100 ms, scale .97 / rows .985, brightness .94) on buttons, rows, tabs, chips, steppers. Not applied to video controls | `index.css`, `ui.tsx`, screens |
| Touch targets | 25 under 44 px | 0 (invisible hit areas, no visual change) | `index.css`, `Workout.tsx`, `Body.tsx`, `Settings.tsx` |
| Numbers | Proportional figures in steppers and count-ups | Tabular figures | `ui.tsx`, `CountUp.tsx` |
| Fonts | Swap with no preload; titles re-flowed (CLS 0.121) | Four first-paint fonts preloaded; CLS 0 | `vite.config.ts` |
| Icons | One `regular` flame among `bold` icons | All `bold` | `Habits.tsx` |
| Skeletons | Tailwind 2 s pulse | 1.6 s low-contrast breathing | `index.css`, `ui.tsx` |
| Logging a set (perf) | 3D engine started cold at the rest moment | Engine warms up in idle steps once the workout settles; the rest dumbbell mounts after the rest entrance. At normal speed: no long tasks during the transition | `room/engine.ts`, `RoomCanvas.tsx`, `Workout.tsx`, `RestScreen.tsx` |
| iOS PWA | No launch screen (blank frame) | Launch screens for 10 iPhone sizes, plus root overscroll suppression and `100dvh` | `index.html`, `public/splash/*` (new), `index.css` |
| Audio | Hard sample edges (clicks); uneven levels | 4 ms / 12 ms gain envelopes and loudness matching at playback; files untouched | `lib/audio.ts` |

## Measurements (same harness on `pre-polish` and `polish`)

Static screens, 3 sizes × 11 states at 3x: **27 of 33 identical**. The other 6 differ by 0.007–0.017 % of pixels,
all from one change: the empty-streak flame icon moving from `regular` to `bold` to match every other icon.

| | Before | After |
|---|---|---|
| Lighthouse perf, Fast 4G + 4x CPU | 93 | **98** |
| CLS | 0.121 | **0** |
| LCP, Fast 4G | 1.0 s | 1.0 s (target < 2 s) |
| FCP, Fast 4G | 0.9 s | 0.7 s |
| Lighthouse perf, default slow 4G | 75 | 82 |
| Accessibility / best practices | 100 / 100 | 100 / 100 |
| Worst interaction latency, normal CPU | 80 ms | 72 ms (target < 100 ms) |
| Interaction latency at 4x CPU: log set / habit / session / summary | 176 / 120 / 72 / 168 ms | 144 / 96 / 56 / 168 ms |
| Jank frames (> 34 ms) logging a set at 4x CPU | 29 | 19 |
| Worst long task, tab switch at 4x CPU | 373 ms | 84 ms |
| Transitions at normal CPU (tab, push, session, habit, summary) | — | 0 jank frames, 0 long tasks, p95 frame 16.8 ms |
| Stamp overshoot | ~12 % (spring ζ 0.56) | 2.4 % squash, single |
| Black or flash frames in captured transitions | — | none (lowest frame luminance never drops toward black) |

Clean mode and reduced motion: both passes are pixel-identical to their pre-polish captures except for the flame,
with identical text. Reduced motion turns every route into a crossfade and removes the press scale. Raw data:
`polish/freeze/{pixdiff.txt,lighthouse.json,motion-*.json}`.

## Freeze proof (`node polish/freeze.mjs check`)

```
PASS  colour literals in source (332)
PASS  localStorage keys (tempo.date, tempo.posters.seen, tempo.punched, tempo.reset.2026-11-28, tempo.tally.seen, tempo.v1)
PASS  video-frame CSS rules byte-identical
PASS  workouts, data, calculations, schema (src/data, src/logic)
PASS  video player, MuscleWiki client, Worker, logo art
PASS  existing public assets (videos, photos, posters, textures, GLBs, audio, icons) unchanged
PASS  visible text per screen (33 screens)
PASS  rendered colours, opacities, fonts per screen (33 screens)

All freeze checks pass.
```

## Skipped because of the freeze list

- **Spacing hierarchy and card variety.** All cards share one surface and one gap; changing either alters layout at rest.
- **Audio file normalisation with ffmpeg.** It would rewrite asset files, so it's done at playback instead.
- **Video frame internals** (glow, static, dropouts, tracking band) and its `backdrop-filter` blur. These are the largest
  remaining compositing cost under software rendering, but they belong to the frozen player.
- **Shadow and light logic.** Already consistent (warm light from above everywhere), so nothing changed.

## Needs your decision

1. **The voice cues and lamp hum are nearly silent.** They peak between −84 and −54 dB, where a normal file peaks near
   −10 dB (like the stamp). The coach voice is effectively inaudible. Fixing it means regenerating them with
   ElevenLabs, a paid call I didn't make. Say the word and I'll redo them.
2. **Wording ideas** in `polish/POLISH.md` (six lines, none applied).
3. **Spacing and card hierarchy** (above), if you're open to a small change in the look at rest.
4. **One check only a real phone can do.** On this test machine, about 1 s of native work runs 1.5 s after a session
   starts (environment map, model decode, video blur), all emulated in software here. It happens after the transition,
   and on an iPhone GPU it should be a small fraction of that. Watch for it on device.

## iPhone test checklist

Remove the app from the home screen and add it again from Safari first, so the new launch screen and icon are used.

1. **Launch.** The sunset icon appears on the dark background instead of a white or black flash.
2. **Tabs.** Switching Today, Week, Progress and History is a quick, calm crossfade with nothing sliding. Tab icons and
   labels dip slightly under your thumb.
3. **Week → a day → Back.** The day slides in from the right and back out to the right, and feels like one gesture.
4. **Start Upper A.** The workout grows out of the spot you tapped and covers the screen in about half a second. Tap
   right away: the button responds instantly, with no dead time.
5. **Log a set.** Watch the DONE stamp fall and hit. With sound on, the thud and the vibration land exactly as the ink
   hits, not before. A tiny squash, no bounce.
6. **Rest screen.** It rises from the bottom. The flip digits fold and drop cleanly with no rebound. The 3D dumbbell
   appears just after the panel arrives, with no stutter.
7. **New best.** The card settles first, then the PR stamp slams down a beat later.
8. **Habits.** Each tick draws the three sunset stripes across one after another. On 4/4 the rays fan out once and
   the ring breathes, gently.
9. **Steppers and chips.** Every press dips and darkens slightly. Weight numbers don't jitter as they change.
10. **Small targets.** The workout progress bars at the top and the 4W / 12W / Year chips are easy to hit with a thumb.
11. **Room photo changes** (Today → Workout, rest). The background crossfades with no blurry or black frame between rooms.
12. **Scroll to the top or bottom.** No pull-to-refresh, and the page doesn't drag the app around.
13. **Reduced motion** (Settings → Accessibility → Motion → Reduce Motion). Routes become simple fades, the stamp just
    appears, and buttons don't scale.
14. **Turn sound on** (Settings → Sound). The stamp, flap and plate sounds start and end cleanly with no clicks. The
    voice cues will still be close to silent (see decision 1).

## Showcase

`showcase/tempo-walkthrough.webm` is a 27 s, 780×1688 recording of Today, the habit ticks to 4/4, Week, a day,
Progress, History, starting a session, and logging a set into the PR moment and rest. It was made by
`showcase/record.mjs` and is not part of the app bundle.
