# N/G12 Iron Room: polish audit (Phase 0)

Taken on 3 December 2026 from the live build (`55819b0`, the "Daybreak" skin), before any change.
Everything below is ranked by visual impact and is fixed in that order. Boxes are ticked as phases land.

## The call

The brief locks the identity to **Iron Room: dark brick and concrete, amber lamp light, blood-red and bone-white
accents, the Cold Open vibe**. The live build is not that: it is indigo and orange with one typeface. So this pass
returns to the locked palette (hex values taken from commit `c3f773c`, the last Iron Room build) and rebuilds the
look as one system. It keeps what the live build does well: a calm Today with one action, a chrome-free session,
a full-width Log bar under the thumb.

The last Iron Room build was rejected as cheap. Its problem was five metaphors at once (sunset photos, glass
cards, taped paper, striped retro type, blood stickers) with no shared light or grid. The rule for this pass is
**one room, one lamp, one cut**: every surface is lit by the same amber lamp, type follows one scale, and
blood-red appears only where something is cut, recorded or sealed.

Locked palette (no other colours; alphas and mixes of these only):

| Role | Values |
|---|---|
| Darks | soot `#0D0B09`, pit `#1A1714`, iron `#2A2622`, steelline `#3A342D` |
| Stone | concrete `#B5AEA2`, ash `#DAD3C7`, brick `#7A3B2A`, rust `#9C4A22` |
| Lamp | amber `#FF9A2E`, core `#FFD45A`, deep `#9A3D14` |
| Bone | bone `#EEE9DE`, `#E2DBCC`, chalk `#FFFAF0` |
| Blood | `#8A0611`, `#B3121B`, dark `#4A0006`, cut line `#FF2A2F` |

## Inventory

**Credentials present (names only):** `FAL_KEY`, `TRIPO_API_KEY`, `BLOCKADE_API_KEY`, `ELEVENLABS_API_KEY`,
`MUSCLEWIKI_API_KEY`, `CLOUDFLARE_API_TOKEN`. Poly Haven needs none. All are used at build time only.

**Connectors:** Adobe, Figma, Canva, ElevenLabs, Mobbin (not connected at Phase 0; once connected it supplied the 25
references in `design-notes/taste-board.md`), Google Workspace, and others unrelated to this work. **Skills used:** frontend-design, design-critique, workflow authoring.

**Already in the repo:** generator scripts in `tools/` for fal.ai, Tripo3D, Blockade, ElevenLabs and Poly Haven;
19 MB of committed assets (room skyboxes, Poly Haven brick and concrete with normal maps, 4 glb props, 74 mp3
cues, a corridor still, an ink bloom); fonts for a serif, a grotesk and a mono already installed.
Spend to date (`COSTS.md`): fal.ai $8.68, Tripo 165 credits, 12 Blockade generations, about 1,300 ElevenLabs credits.

**Data safety:** all 10 cloud backups copied to `snapshot-2026-12-03:<id>` (no expiry), verified byte for byte,
with a second copy kept outside the repo.

## Baseline

- **Captures:** 20 states at 360x740, 390x844 and 430x932, plus a recording of the intro (`node qa/capture.mjs`).
- **Lighthouse mobile (median of 3):** performance **81**. FCP 2.5 s, LCP 4.1 s, TBT 177 ms, CLS 0, 515 KB
  transferred (`node qa/lighthouse.mjs`). Flagged: render-blocking CSS and fonts (750 ms), unused JavaScript (450 ms).
- **Bundle:** entry chunk 605 KB, Progress chunk 446 KB (the chart library), CSS 48 KB.
- **Checks:** types clean, 58 tests pass, layout audit 0 issues.

## Findings, ranked by visual impact

Sources: my own pass over every capture, an independent craft review (26 findings), and the code.

### 5: the first thing anyone notices

- [x] **1. Wrong world.** Indigo and orange, a CSS gradient for a sky. None of the locked identity is on screen:
  no concrete, no brick, no lamp, no blood, no bone. Fix: locked tokens, three surface levels, one lamp-lit wall
  behind every screen.
- [x] **2. One typeface shouting.** Expanded Black sets the title, the tempo, the exercise, the set label and both
  numerals on one screen; at least nine display sizes are in use and 31 ad-hoc pixel sizes in source.
  Fix: three families with roles (display serif, grotesk, mono numerals) on one fluid scale.
- [x] **3. The session hides its inputs.** At 360 px the weight and reps start at 80% of the screen height and the
  plus and minus buttons are off screen. Progress is stated three ways in the header.
  Fix: compact header, load and reps directly above the Log bar. Logging logic is untouched.
- [x] **4. The tab bar slices content.** A translucent capsule with no scrim cuts a line of text in half on every
  tab; four of five tabs are unlabelled; its colour changes per tab.
  Fix: opaque bar with a fade above it, five labels, one fixed active state.
- [x] **5. A failed load is a blank screen.** There is no error boundary anywhere.
  Fix: a designed failure panel inside the shell with Retry.
- [x] **6. Transitions are default.** Pages fade and slide; nothing is shared between screens; the intro is a CSS
  sun, not the Cold Open. Fix: blade-cut wipes on the View Transitions API, shared elements, the Cold Open back.

### 4: obvious within a few seconds

- [x] **7. Today's hero floats.** 100 px of empty gradient above the date; the one action sits in the top half;
  the week strip is seven 8 px bars at 1.1:1 contrast and reads as a loading skeleton.
- [x] **8. Moments don't land.** Logging a set draws a thin slanted line that reads as a rendering fault. The
  record screen is a stock trophy icon. Rest loses its main button at 360 px. Workout complete buries Done at the
  bottom of a 1,240 px scroll.
- [x] **9. Seven primary buttons.** Different heights, radii and fills for the same job on seven screens.
- [x] **10. Six page headers.** No shared baseline, two pager styles, bare text for Back.
- [x] **11. Empty, first-run, loading and offline are undesigned.** A dash that looks like a redaction bar, a
  skeleton at 4% white, an apology in body copy, a 20 px icon alone in a card.
- [x] **12. History truncates its own number** ("40....") and lists twelve sessions in one slab.
- [x] **13. Settings is a 3,700 px drawer** with two sound systems, a missing number, and Replay intro styled the
  same as Start over. No Vibe, haptics or ambience controls even though the settings exist in storage.
- [x] **14. The exercise page repeats itself** (title twice, tempo twice) and has no media frame.

### 3: visible to anyone looking

- [x] **15. Stock icons** in four weights and thirteen sizes; one glyph for two different actions.
- [x] **16. The chart is static.** Labels sit on the stroke, ticks are irregular, nothing draws in, nothing scrubs.
- [x] **17. Five ring constructions** for rest, session, tempo, habits and the dial.
- [x] **18. One flat panel does every job;** ten corner radii; sibling cards padded 20 and 24.
- [x] **19. Controls are browser defaults:** native date field, a 14 px slider thumb, cloned toggles.
- [x] **20. Tap targets sit at the 44 px floor** even mid-set; exits live in the top corners.
- [x] **21. Numbers are written four ways** (35x10, 30 lb x 10, 40 x 10) and arrive without motion.
- [x] **22. Motion breaks its own rules.** Titles animate `font-stretch` and folds animate `height`, both of
  which force layout every frame. Haptics call `navigator.vibrate`, which does nothing on iPhone.
- [x] **23. No graphic system.** No medals, no empty-state art, no category glyphs, a plain share card, an app
  mark that could belong to any app.

### 2: craft

- [x] **24. Sound is two systems** with uneven loudness and no single mute.
- [x] **25. PWA launch is off-brand.** `theme-color` is `#070708`, the manifest says `#0D0B09`, the page is indigo.
  The service worker precaches about 10 MB of art the app no longer shows.
- [x] **26. Screens restate facts** (224.6 lb three times on Progress; the walk four times on a rest day).
- [x] **27. Performance is 81,** below the 90 target.

## Result (7 December 2026, after Phase 4)

Measured on the final build of `claude/iron-room-award-polish` with the same tools as the baseline.

- **Lighthouse mobile (median of 3):** performance **94** (94, 94, 95), was 81. FCP 2.1 s (was 2.5), LCP 2.9 s
  (was 4.1), TBT 37 ms (was 177), CLS 0, 583 KB transferred (`node qa/lighthouse.mjs`).
- **Transitions at 4x CPU:** 14 moves (every tab, a day pushed and popped, Start workout, log a set, the superset
  partner, rest ready), three runs: no long task over 50 ms in any of them, layout shift 0 on every move
  (`node qa/perf-cuts.mjs`). The cut frames hold: the page you leave holds, the wall holds still, a title travels
  with its hole (`node qa/cut-frames.mjs`).
- **Flows:** 42 of 42 (`node qa/flows.mjs --videos`): seven sets logged and stored as shown, then finished, with
  every other session, weigh-in, habit and setting unchanged; leaving and resuming a session; discarding one; the
  Classic and Cold Open vibes both ways; and a MuscleWiki demo streamed through the token Worker and played.
- **Keys:** no credential name, value or secret-shaped string in the build (`node qa/no-keys.mjs`).
- **Bundle:** entry chunk 521 KB (176 KB gzip), was 605 KB; the Progress chunk is 36 KB, was 446 KB (the chart
  library is gone); the offline cache is 4.6 MB, was about 10 MB.
- **Checks:** types clean, 277 tests pass (was 58), layout audit 0 issues across 63 captures.
- **Review:** three polish loops after the screens were rebuilt. Each had three fresh reviewers (a creative
  director on the stills, a QA lead who used every flow, a motion director frame by frame) with independent
  verifiers trying to refute every fix: 55, 53 and 53 findings, each round's regressions given a second pass.

Still open: no test on a real iPhone or in Safari; at 360 px opening Form during a set covers the steppers (the Log
bar then says what it will log) and leaves a band of wall; the Start over sheet's button starts 29 px below a
375 x 667 screen (the sheet scrolls).

## Worth keeping

Today's single-action stack. The chrome-free session with the Log bar under the thumb. Arm's-length numerals.
The one-line target ("Last week 35 lb x 10. Get 11."). The Week list's date rail. Flexible weeks. The TV.
