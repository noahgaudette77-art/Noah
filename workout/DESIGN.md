# N/G12 Iron Room: design system

One room, one lamp, one cut.

- **The room.** A private gym in the sub-basement of a tower, after hours. Cast concrete and iron.
  It is always night.
- **The lamp.** One amber pendant. It is the only light in the product. Every surface is lit from above by it and
  everything else falls to soot.
- **The cut.** A blood-red razor line. It appears when something is decided: a page turns, a set is logged, a
  record falls.

Three rules follow, and they settle most questions:

1. **Amber is light, not paint.** It marks the one primary action on a screen and anything live (the active tab,
   a running clock, today). Never a decorative fill, never a gradient wash.
2. **Blood is rare.** The cut line, a record's seal, a destructive confirm, a number that went the wrong way.
3. **Bone is for words and documents.** Type is bone on the dark. A few things are documents (the record
   certificate, the weekly report, the share card) and are printed on bone stock with ink type.

The finish to match is Apple Fitness+, Whoop and Linear: one grid, one scale, optical alignment, nothing default.
The mood is corporate horror: precise and cold, with one thing wrong.

## 1. Colour (locked: no other colours; alphas and mixes of these only)

| Token | Value | Role |
|---|---|---|
| `--soot` | `#0D0B09` | the page; where light does not reach |
| `--pit` | `#1A1714` | plate: a raised surface on the wall |
| `--iron` | `#2A2622` | control: buttons, fields, chips, tracks |
| `--steel` | `#3A342D` | pressed state, strong edge |
| `--bone` | `#EEE9DE` | primary text; document stock |
| `--concrete` | `#B5AEA2` | secondary text (8.9:1 on soot) |
| `--dim` | `#8F887D` | tertiary text on soot and pit only (5.0:1 on pit); never on iron |
| `--amber` | `#FF9A2E` | light: the primary action, live state |
| `--amber-core` | `#FFD45A` | the hot centre of light; good news in text |
| `--amber-deep` | `#9A3D14` | amber in shadow: tracks under amber fills |
| `--ink` | `#100F0E` | text on amber and on bone |
| `--blood` | `#B3121B` | seals and fills (bone text on top, 5.6:1) |
| `--blood-deep` | `#8A0611` | blood in shadow |
| `--blood-dark` | `#4A0006` | the darkest red: ink bloom, track under blood |
| `--cut` | `#FF2A2F` | the emissive cut line; red text at 14 px and up (5.2:1 on soot) |
| `--brick` / `--rust` | `#7A3B2A` / `#9C4A22` | materials only (medals) |
| `--bone-hi` / `--bone-2` | `#FFFAF0` / `#E2DBCC` | highlight and shade on bone stock |
| `--line` / `--line-2` | bone at 8% / 14% | hairlines |

There is no green. Good news is `--amber-core`, bad news is `--cut`, neutral is bone.
The TV (`src/demo`, `tv.css`) keeps its own colours and fonts and is never restyled.

## 2. Type (three self-hosted families)

| Family | Use | Notes |
|---|---|---|
| **Bodoni Moda** (variable) | titles, hero numerals, moments | weight 500 to 600; `font-variation-settings: 'opsz' 28` at 34 px and up so hairlines survive on dark; lining figures; its latin face is the package's with W kerned against the lowercase as V is (`tools/kern-bodoni.py`) |
| **Instrument Sans** (variable) | interface, body, labels, buttons | weight 400 to 650 |
| **Martian Mono** (variable) | numbers read as data: tables, chips, clocks in chrome, deltas, units | `font-stretch: 80%` below 15 px |

| Role | Size / line | Face |
|---|---|---|
| `display-1` | clamp(44px, 12.5vw, 56px) / 0.98 | Bodoni 560. The hero title. Once per screen. |
| `display-2` | 34px / 1.05 | Bodoni 560. Page titles. |
| `display-3` | 24px / 1.12 | Bodoni 560. Moments, section leads. |
| `numeral-1` | clamp(72px, 22vw, 96px) / 0.9 | Bodoni 500. Steppers, the rest clock. |
| `numeral-2` | 44px / 1 | Bodoni 500. Stat values. |
| `numeral-3` | 28px / 1 | Bodoni 500. |
| `heading` | 18px / 1.25 | Instrument Sans 600 |
| `body` / `body-2` | 16px / 1.45, 14px / 1.4 | Instrument Sans 400 |
| `label` | 13px / 1.3 | Instrument Sans 500, `--concrete`, sentence case |
| `data` / `data-s` | 13px, 11.5px | Martian Mono 450, stretch 80% |

Rules. Display type appears once per viewport and two display blocks never touch; it kerns and balances its lines.
Labels are sentence case; no tracked capitals, no eyebrow above every heading. Digits that change sit in fixed-width
cells. One form for a set everywhere (`SetText` in `src/components/ui.tsx`): load first, then reps, `35 lb × 10`; a
prescription is `35 lb × 8–12, 4 sets`; a load per dumbbell keeps `each`. Figures in `data`, units and the × in
`label` style.

## 3. Space, radius, depth

- **Spacing:** 4, 8, 12, 16, 24, 32, 48, 64. Page gutter 20 px. Sections are 32 or 48 apart. Siblings share padding.
- **Radius:** `--r-s` 10 px (chips, small controls), `--r-m` 16 px (plates, buttons, fields), `--r-l` 28 px
  (sheets), full for toggles and round icon buttons only.
- **Depth is light, not shadow.** No drop shadows on dark.
  - Level 0, the wall: the ambient layer (section 6).
  - Level 1, plate: `--pit`, a top-light edge `inset 0 1px 0 rgba(255,212,90,.07)`, a hairline `inset 0 0 0 1px var(--line)`.
  - Level 2, control: `--iron` with the same two edges.
  - Lit: amber fill with a soft halo `0 10px 36px -12px rgba(255,154,46,.55)`; the halo breathes on the primary action.
  - Document: bone stock, ink type, a blood seal. Used for the record certificate, weekly report and share card.
- **Tap targets:** 44 px minimum; 56 to 64 px for anything used mid-set, at least 12 px apart. Primary and escape
  actions sit in the bottom third on focus screens (session, rest, record, summary).

## 4. Components (one of each)

- **Button.** Heights 64 (thumb bar), 52 (default), 44 (compact). Variants: `primary` (lit), `secondary` (iron),
  `quiet` (bone text, 1 px underline offset 4 px), `destructive` (blood outline; fills blood on confirm).
  Pressed: scale 0.97 and one level darker. Disabled: 40% and no halo.
- **Plate.** Level 1 surface, padding 20, radius 16. **Row.** 56 or 72 high, hairline between rows, chevron at 3:1.
- **Chip.** 32 high, radius 10, iron; selected is bone fill with ink text. Bone fill means "selected", nothing else.
- **Segmented control.** Iron track, bone thumb that slides (spring), ink text on the thumb.
- **Toggle.** 52 by 32; off is iron with a concrete knob. On is steel with a bone knob, or, for a master switch (the
  one that turns a whole group on: Sound, the living wall), amber with an ink knob. One lit switch per group, and
  nothing in it brighter than its master. The knob gives under the finger; the colour, its travel and its size then
  change together in one `instant` move.
- **Stepper.** A numeral over its unit with minus and plus at 56 px on either side.
- **Ring.** One primitive: 6 px stroke, round caps, track at 12% bone; amber when live, bone when idle.
- **Stat tile.** Label, `numeral-2` value that shrinks to fit (never an ellipsis), unit. One colour.
- **Page header.** Title on one baseline across tabs; optional line under it; optional trailing action. It
  collapses to a 52 px bar with a 17 px title as the page scrolls: the large title rises over the bar's backing and
  fades as it goes, and the small title comes in once the large title's last line has passed its place (measured per
  title, so a title of two lines hands over later), so the bar is never empty and never shows two titles on one line.
  A page with a Back row keeps a Back in the bar for the thumb, and is never without one: the bar's Back and its
  backing come in together over the 24 px of scroll before the page's own Back row has left (46 px), whole and
  tappable from there; the small title keeps its own handover, and the large title passes under the bar there (chrome
  on top). The header's Back is the one screen readers hear.
- **Tab bar.** Docked, opaque soot with a fade above it so content never shows through; five labelled tabs; the
  active tab is lit (amber icon and a 2 px amber bar that slides between tabs).
- **Sheet.** Radius 28 on top, drag to dismiss with rubber-banding. **Banner.** One line, iron, for offline.
- **Empty state.** Keeps the page skeleton; one drawn glyph, one line, one action.
- **Error panel.** Inside the shell: what happened, Retry, Back to Today.
- **Skeleton.** The real layout's blocks at one surface level up, with a sheen that sweeps once per 1.6 s.

## 5. Icons and graphics

One family drawn for this product on a 24 px grid: 1.5 px stroke, butt caps, mitre joins, no fills. The active
state fills the main shape and cuts a 1.5 px diagonal notch through it. Sizes 16, 20 and 24. One glyph per action.
Medals, seals and trophies are rendered objects (iron, brass, blood enamel) lit by the same lamp.

## 6. Motion

Tokens live in `src/motion/tokens.ts` and are the only source of durations and curves. They were checked against
25 reference flows (`design-notes/taste-board.md`), which added the `settle` step and the beat.

| Token | Value | Use |
|---|---|---|
| `instant` | 90 ms | press, toggle |
| `fast` | 160 ms | small state changes, exits |
| `base` | 260 ms | tab cut, chips, rows, moves under about 200 px |
| `settle` | 340 ms | sheets; push and pop with a shared element |
| `slow` | 480 ms | a hero number or medal landing, count-ups |
| `cinematic` | 900 ms and up | the Cold Open and the record's hold; always skippable, never in front of logging |
| `ease.cut` | `cubic-bezier(0.83, 0, 0.17, 1)` | the blade: wipes, anything that divides |
| `ease.tab` | `cubic-bezier(0.2, 0.6, 0.2, 1)` | the tab cut and the tab bar's lit bar: moving from its first frame, landing as hard as the blade, so the edge answers the tap |
| `ease.weight` | `cubic-bezier(0.22, 1, 0.36, 1)` | iron set down: things arriving |
| `spring.press` / `sheet` / `heavy` / `stamp` | see file | press release; sheets and swipes; needles and medals; seals |
| stagger | 40 ms a step, 6 steps at most, above the fold only | lists and rows |
| beat | 100 ms a step, 3 at most | hero items: a headline figure, three totals, a medal |

- **The cut.** Every route change is a hard diagonal wipe (12 degrees off vertical) on the View Transitions API;
  the new page is revealed behind the edge, which is whole on screen from the cut's first frame (a wedge of the new
  page already showing) and crosses the page's width. Forward moves cut left to right, back moves right to left. Tab changes
  use the plain edge at `base` on `ease.tab`; push and pop use `settle` on `ease.cut`. Decisive changes (start a
  session, finish, a record, the Cold Open) add the 2 px `--cut` line riding the edge. The page is built and laid out
  before its cut (every tab once while the app is idle after launch, any page from the finger's pointerdown on a tab
  or a link, after the press has been drawn), and a tab stays mounted off screen, skipped by style and layout until it
  is asked for again, so the edge starts within a frame or two of the finger lifting and the cut's update only swaps
  two pages; going into the session takes the other pages down. A page built off screen never plays its own arrivals:
  the cut is its arrival. A move asked for before the cut it replaces has started takes its place (one cut, from the
  page on screen to the latest page), and a finger held on the page being left reaches nothing on the page reached. A tap during
  a cut is never lost: it finishes that cut and starts its own. Shared elements morph across the cut (a
  day's title, an exercise's name, the Start button into the session). A title is carried on `ease.weight` (nine
  tenths of the way by 40% of the move) and keeps one baseline and one cap height in both its faces; the face it
  leaves holds and goes in the first 40% of the move, the face it reaches comes in over the last 60% on weight, so it
  is whole as it lands. Both pages open a soft hole the title's size plus 8 px that travels under it on the same
  clock, so at any frame only what the title covers is hidden. The Start button lands in its own slot and the
  session's bar settles down after the cut. No cross-fades, except as the reduced-motion fallback: a still of the
  page you leave fades out at `fast` over the page you reach, which is whole underneath from the first frame.
- **Press.** Every control has a pressed state (scale and one level darker) on pointer down, with a tick and a
  haptic where it helps.
- **Sheets and swipes** follow the finger, rubber-band at their limits and settle with a spring that inherits the
  release velocity.
- **Chrome holds still.** The tab bar, the wall and the header line never take part in a cut; one element at most
  travels across it. The wall's light changes only once the edge has passed. Confirm in place first, then move;
  feedback never blocks the next tap; a sheet takes no tap until it has arrived (`settle`, or the spring at rest).
- **Numbers** roll (odometer columns) or count; they never pop, and never under a cut: a figure that arrives with its
  page waits for the edge to pass, its cells empty (never a zero-padded wheel), then each digit rises into its own
  line box, least significant first. A value under the thumb steps once: every digit that changes moves one row, old
  out and new in, at `fast` on weight, inside its line box, never through the digits between and never settling.
  A page's own figures are stated when it is opened and roll only when their value changes. The rest clock is the exception: its digits swap and only its ring moves. **Charts** draw in once the edge
  has passed: the data line first by stroke-dash (`slow`, weight), then the comparison; bars rise in a stagger; a
  finger on the chart scrubs a hairline and a readout.
- **Loading** is a sheen skeleton that matches the final layout; content arrives in a 40 ms stagger; layout never
  shifts. Logging a set is optimistic: the chip fills on touch.
- **Ambient.** One cast-concrete wall behind every screen, lit in real time by the lamp: a slow breath, dust in the
  cone, a rare flicker (never more than three dips a second), and a red light leak on the Cold Open and the record.
  A page change moves only the lamp (where it hangs, how far it reaches), after the edge; a lamp that changes rooms
  (into or out of the session, whose bare bulb hangs low behind the numerals) is never carried through the page: it
  goes down where it hung and comes up where it hangs next, so the light under it rises from its centre. It pauses when the tab is
  hidden and drops to a still on reduced motion, Save-Data or a slow device.
- **Rules.** Animate transform and opacity only (the wipe's clip-path on view-transition snapshots is the one
  exception). No layout properties, no `font-stretch`, no `height`. Lazy-load 3D. Everything has a reduced-motion
  fallback.

## 7. Sound and haptics

One model: master on or off, one volume, then channels (interface, session cues, narrator, room tone).
Interface sounds sit at -20 LUFS, cues at -18, the narrator at -16, beds at -28. Haptics: `navigator.vibrate`
where it exists; on iPhone the switch-input tap; otherwise sound stands in.

## 8. One signature per screen

| Screen | Signature |
|---|---|
| Cold Open | Black. The lamp comes on over the wall. The name, then today's session. A blade cut opens the app. |
| Today | The hero sits in the lamp's pool on the lit wall; the Start button is the brightest thing in the room. |
| Session | The numerals; logging a set stamps the chip and cuts to rest. |
| Rest | One ring draining; the room dims with it and comes back up at zero. |
| Record | A medal struck in the light on a bone certificate, with an ink bloom behind it. |
| Summary | The session's report: figures roll in, one seal if a record fell. |
| Week | The date rail; today's row is the one under the lamp. |
| Progress | Report-style charts that draw in and scrub. |
| History | A timeline by week that reveals as it scrolls. |
| Settings | Vibe, sound and haptics, grouped; quiet. |

## 9. Voice

Terse and sure. Second person. Plain verbs. No exclamation marks, no filler, no apology.
"Last week 35 lb × 10. Get 11." "No weigh-ins yet. Log the first one." "Offline. The cues still work."

## 10. Never

Glass cards. Gradient washes. Neon glow. Taped paper. Typewriter or script fonts outside the TV. Striped retro
type. Emoji. An all-caps tracked label over every heading. Facts joined with middle dots in place of layout.
Arrows in button labels. Five metaphors on one screen. Any colour outside section 1.
