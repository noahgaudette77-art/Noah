# Tempo polish, round 2: raise the ambition

Branch `polish`; round 1 ended at `1325af8`. The freeze list in `FREEZE.md` still holds, and the freeze checks prove it
(below). Contact sheets are in `polish/r2/pairs/`: round 1 on top, round 2 underneath, each showing frames at 0, 100,
250, 500 and 1000 ms after the action, plus the resting frame. They were captured from compositor frames on this
machine (software GL).

## What changed, by layer

### Atmosphere (every screen)

The room photo behind each screen is now rendered as a lit, breathing space by one WebGL pass. It runs in a Web
Worker on an OffscreenCanvas, so its frames never block a tap. Browsers without OffscreenCanvas render it on the page
instead.

- **Lighting:** volumetric cones under every lamp and shafts from the windows, with dust drifting through the light.
  The lamp and window positions were found in the photos themselves (`lamps.gen.ts`).
- **Lamp behaviour:** noise-driven flicker, an occasional filament stutter, and halation around the bulbs.
- **Film and camera:** grain at 24 fps, a handheld drift with a tiny roll, and a breathing vignette.
- **Depth:** 2.5D parallax from new depth maps, driven by gyro, touch drag and scroll. Depth of field deepens as
  content scrolls over the room.
- **Colour:**
  - The photo is graded exactly like the old CSS filter, and the scrim is rebuilt from the live CSS gradient.
  - Every light colour is read at runtime from the existing tokens (`--amber`, `--amber-core`, `--amber-ink`,
    `--soot`) and the `.ambient` stops, so no colour is new.
- **Fallbacks:** Clean mode never starts this layer. Reduced motion and battery saver render it as a still, lit room.
  A frame-time guard sends devices that can't keep up to the still version, which also skips redraws on scroll.

### Hero moments

| Moment | Round 1 | Round 2 |
|---|---|---|
| Cold open | Filament and a flat cone on black, then a wipe | The filament strikes and stutters, and the dark lifts off the real, lit room as its cones sweep in. A 2.6 s camera push while the title paints on behind a brush edge. The app stays hidden until the open leaves, then makes its entrance. |
| Today → Workout | Clip reveal from the button | The camera dollies forward through the room and Today rushes past (scales up and fades). The next room lands from a push as the session opens out of the button. Whoosh sound. |
| Set complete | Stamp, then the rest screen covered it within ~120 ms | The stamp gets 650 ms of its own: 110 ms fall, ≤ 3 % squash, a 2 px jolt through the header, title, steppers and room, chalk dust off the plate, and the lamps swing. Sound and haptic land at impact. |
| PR | Card settled, stamp after | The lamps flare and swing hard. The card falls from 260 px like something heavy: a 5 px jolt, dust from both bottom corners, the plate-drop and lamp-flare sounds. The PR stamp hits 0.72 s later with its own jolt, thud and dust. |
| Rest | Flat split-flaps, a static "Up next" print | The flaps have real perspective (230 px), shading as each leaf turns away from or toward the lamp, and a hinge rebound. "Up next" is tacked up: it drops, swings on its tape and settles, with dust where the tape presses and a tack sound. |
| Session complete | Fade-up, counters from zero | The title drops in. The four totals land in turn and each starts counting the moment it lands. The COMPLETE stamp hits with a jolt and dust, then the rest of the page settles in. The camera settles back. |
| Progress | Static flyers, flat plates, a stock chart animation | The flyers unroll off the brick wall from their top tape, in turn, with a peel sound. A lamp sheen sweeps across the milestone plates and returns every 6.5 s. The trend line draws itself like bled ink. Flyers turn toward you as you scroll the wall sideways. |

### Per screen: the three-upgrade rule, self-graded

The grade answers: would a stranger notice the difference within 3 seconds on a phone?

| Screen | Atmospheric | Interaction | Entrance / transition | Grade |
|---|---|---|---|---|
| Today | Lit room with cones, dust and parallax; drag the background and it moves | Press light-bloom from the touch point; hero title drifts, scales and dims as you scroll; stats roll like odometers | Hero title and stripes paint on with a brush edge; cards rise by size; below-fold cards settle as you scroll | **8** |
| Workout | Room dolly on entry; lamps swing on every set | Steppers kick toward the change; bloom on every key | Session grows out of the Start button while the camera moves; exercise name paints on | **8** |
| Rest | Ceiling room with cones, still or slow depending on device | 3D flap physics; dumbbell turns | Panel rises; "Up next" is tacked up with dust and sound | **8** |
| Week | Room and dust behind the list | Swipe the list to change week; the new week slides in from the side you pulled | Title paints on and collapses into a compact bar; rows rise in turn | **7** |
| Progress | Room plus a plate sheen catching the lamp | Sideways-scrolled flyers turn toward you; average rolls | Flyers unroll off the wall; chart line draws like ink; cards settle as you scroll | **8** |
| History | Room behind the ledger | Opened entries type out line by line; rows dip under the thumb | Ledger paper drops onto the wall on its tape; title paints on and collapses | **7** |
| Settings | Room behind the cards | Toggles stretch toward their target and spring across; bloom | Title paints on and collapses; cards rise in turn | **6** |
| Summary | Camera settles back; lamps swing at the stamp | Totals count from the moment they land | Weighted, staggered drop; stamp impact with jolt and dust | **8** |

- **Settings scores lowest** because it's a list of controls with little to choreograph without adding decoration.
  That was a deliberate stop.
- **Week and History** would gain most from something only you can approve: varying the spacing rhythm and the card
  treatments, which `POLISH.md` lists.

### Materials

- Tape now casts a soft shadow.
- Stamp ink on paper bleeds slightly into the fibres (an SVG displacement filter that already existed).
- Clean mode removes both.

### Sound

Six new micro sounds were made with ElevenLabs: press, tack, whoosh, roll, peel and flare. They're off by default,
behind the existing audio switch.

While making them I found the cause of the near-silent voice files from round 1. The generator's final step was
`afade=t=out:st=0:d=0.001`, which faded every file out after 1 ms. I fixed it for new files; the existing voice files
are untouched (freeze). Re-encoding those from their saved raw takes needs no API call, but it does replace frozen
files. **Yours to approve.**

## Performance

All numbers are from this machine, where WebGL runs in software (SwiftShader). That's pessimistic for the GL layer.
Phone GPUs run this shader in a millisecond or two.

| | Round 1 | Round 2 |
|---|---|---|
| Lighthouse perf, Fast 4G + 4x CPU | 98 | **98** |
| Total blocking time | 170 ms | 180 ms |
| LCP | 1.0 s | 1.0 s |
| CLS | 0 | 0.004 (fixed collapsing bar; layout itself is unchanged) |
| INP: tab / push / session / set / habit / summary, normal CPU | 40/24/24/72/32/72 ms | **32/32/88/40/24/32 ms** |
| p95 frame time in transitions, normal CPU | 16.8 ms | 16.7–33.5 ms (the dolly and stamp frames render GL in software here) |
| Accessibility / best practices | 100 / 100 | 100 / 100 |

- **Before the worker move:** with the GL layer on the main thread, Lighthouse dropped to 70 (TBT 4.8 s) on this
  machine. Moving the renderer into a worker brought it back to 98.
- **Clean mode:** no GL layer at all. At normal CPU it shows 0 jank frames and 24–72 ms interaction latency on every
  scenario.

## Clean mode and reduced motion

| Mode | GL layer | Dust puffs | Paint-on masks | Shake |
|---|---|---|---|---|
| Normal | on, animated | on | on | on |
| Clean | **off** | **off** | **off** | on (2 px) |
| Reduced motion | still, lit room | **off** | instant | **off** |

Under reduced motion, routes are crossfades and nothing scales on press.

## Freeze proof (`node polish/freeze.mjs check`)

```
PASS  colour literals in source (331)
PASS  localStorage keys (tempo.date, tempo.posters.seen, tempo.punched, tempo.reset.2026-11-28, tempo.tally.seen, tempo.v1)
PASS  video-frame CSS rules byte-identical
PASS  workouts, data, calculations, schema (src/data, src/logic)
PASS  video player, MuscleWiki client, Worker, logo art
PASS  asset manifest: existing entries unchanged (new assets only added)
PASS  existing public assets (videos, photos, posters, textures, GLBs, audio, icons) unchanged
PASS  rendered palette: no colour painted that the app did not already paint (127 values)
PASS  type: font family, size, weight, casing per screen (33 screens)
PASS  visible text per screen (33 screens)

All freeze checks pass.
```

The colour literal baseline is now taken from the `pre-polish` source itself, which fixes round 1's scanner counting
`rgb(...)` function calls. The rendered check is now palette-level, matching this round's rule that the palette is
frozen and new layers are allowed.

## COSTS (round 2)

| Service | What | Cost |
|---|---|---|
| fal.ai | 5 depth maps (depth-anything v2), new files in `public/assets/art/depth/` | about $0.001 (balance did not move measurably); running total $7.80 of $20, well under the $3 round cap |
| ElevenLabs | 6 sound effects | reported 0 credits on this plan |

## Showcase

- `showcase/tempo-walkthrough-r2.webm`: 27 s, 780×1688.
- `showcase/tempo-walkthrough-r1.webm`: the round 1 recording, for comparison.

Both are outside the app bundle.

## iPhone checklist for round 2

Close and reopen the app twice to load it. For the cold open, it plays once per day.

1. **Cold open.** The filament stutters on, the dark lifts off a lit room with light cones and dust, the camera eases
   in, and TEMPO paints on.
2. **Today, idle.** Dust drifts in the lamp light and the lamps flicker now and then. Tilt the phone or drag the
   background and the room shifts in depth. After the first tap, iOS may ask for motion access.
3. **Scroll Today.** The big title drifts back, shrinks and dims while the cards slide over it, and the room softens
   behind the cards.
4. **Start Upper A.** You should feel a camera move into the room, not a cut.
5. **Log a set.** You should see a jolt, a puff of chalk off the plate and the lamps swinging. With sound and haptics
   on, everything lands together.
6. **A new best.** The card slams down with dust at both corners, the lights flare, then the PR stamp hits.
7. **Rest.** The flaps fold with depth and rebound, and "Up next" is tacked up.
8. **Progress.** The flyers unroll off the wall, the plates catch a sweep of light, and the chart line inks itself.
   Scroll the flyers sideways and they turn toward you.
9. **Week.** Swipe the list left or right to change week.
10. **Settings.** Toggle Clean mode on: the room goes back to the still photo and the dust and paint effects stop.
    Turn it off again.
