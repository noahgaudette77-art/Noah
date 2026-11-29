# Tempo design system (reality pass, 2026-11-29)

The mood stays what it was: the dark, warm-amber room, the zone photographs, the sunset palette, the poster art and
the demo videos are frozen. This document covers everything around them: one type system, one card, one set of
components, one set of tokens. The aim is a quiet app with **one hero per screen**. When two options were close,
the more restrained one won.

The previous direction documents are archived in `docs/design/` (`DESIGN-v3-iron-room.md`, `DESIGN-v2-night-session.md`).

References:
- **HIG**: Apple Human Interface Guidelines (Layout, Typography, Tab bars, Navigation bars, Sheets, Lists and tables, Buttons, Accessibility, Motion).
- **M3**: Material Design 3 (Layout spacing, Type scale, Shape, Elevation, Buttons, Segmented buttons, Bottom sheets, Snackbar, Empty states, Motion).

## 1. Tokens (`src/styles/index.css` `:root`, `tailwind.config.js`, `src/lib/motion.ts`)

| Token | Values | Why |
|---|---|---|
| Spacing | 4 pt grid on an 8 pt rhythm: `--sp-1..7` = 4, 8, 12, 16, 24, 32, 48 | M3 Layout: 4 dp base grid. HIG Layout: consistent margins; 16 pt side margins on phones (`.gutter`). |
| Radius | `--r-s` 8 (chips, small controls, tiles), `--r-m` 14 (cards, buttons, list groups), `--r-l` 24 (sheets) | M3 Shape: a small set of corner families by component size. |
| Elevation | `--e-1` surface (hairline highlight and a 1 px shadow), `--e-2` raised (toasts), `--e-3` overlay (sheets) | M3 Elevation: three levels are enough. In a dark UI, depth comes from a lighter surface, not a bigger shadow. |
| Surfaces | `--surface-1` #1A1714 (cards), `--surface-2` #221E1A (raised, secondary buttons, the session bar) | Both colours were already in the palette. Cards are flat; the gradient plates are gone. |
| Motion | easing standard, decelerate, accelerate; durations `--d-xs` 100, `--d-s` 180, `--d-m` 320 ms; springs firm/soft | M3 Motion: easing and duration tokens. HIG Motion: brief, purposeful, optional. Everything honours Reduce Motion. |
| Docked bars | `--tabbar-h` 64, `--minibar-h` 56, `--dock` (set by the shell) | The content inset is computed from the bars, so nothing hides behind them. |
| Icons | Phosphor, one weight (bold) at 20/24 px; the selected tab uses the filled variant | HIG Tab bars: a filled symbol marks the selected tab. |

No colour was added. A freeze check (`polish/freeze.mjs`) fails on any colour literal or painted colour that was not already in the app.

## 2. Type: six styles

| Style | Class | Face | Size / line | Use |
|---|---|---|---|---|
| Hero | `.t-hero` (+ `.retro` 3D offset) | Big Shoulders 900, caps | 60 (84 on wide), fitted to the longest word | **One per screen**: the large title, the rest timer, the active set's numbers, the PR value. The only place the 3D offset appears. |
| Title | `.t-title` | Big Shoulders 800, caps | 26 / 1.0 | Card titles, exercise names, day numbers. |
| Numeral | `.t-num` | Big Shoulders 800, tabular | 40 / 1.0 | Metrics (sets, volume, average weight). |
| Body | default, `.t-body` | Instrument Sans 400; 600 for emphasis | 16 / 1.4 | All running text, list-row titles, button labels. |
| Caption | `.t-caption` (`text-sm`/`text-xs` map here) | Instrument Sans 500 | 13 / 1.35 | Secondary lines, metadata, tab labels. |
| Label | `.label` | Special Elite, caps, +0.08em | 12 / 1.3 | Small section labels only. |

The scale is in `rem`, so the user's text size setting scales it. HIG Typography: Dynamic Type, a limited set of
text styles, large titles. M3 Type scale: display, title, body and label roles.
The audit (`qa/audit.mjs`, `types` check) fails if any screen shows more than six family × size combinations.
The brush script survives only inside the frozen demo player (its channel logo); the wordmark is now TEMPO in the display face.

**Text on the photo** uses chalk or ash only, never the grey tones, and every line is measured from real pixels
(`photo` check, WCAG AA: 4.5:1, or 3:1 for large text). Anything denser goes on a card.

## 3. Components (`src/components/ui.tsx`, `Shell.tsx`)

| Component | Notes | Reference |
|---|---|---|
| **Card** | One flat surface, `--r-m`, `--e-1`. `accent` adds a single 3 px edge in the day-type colour (orange lifting, teal conditioning, gold recovery, plum rest), only where the colour carries meaning. | M3 Cards (filled). |
| **Button** | `primary` (the sunset fill, flat; one per screen), `secondary` (surface-2 and a hairline), `tertiary` (amber text), `danger`. States: default, pressed (100 ms dip to 98 % and 90 % brightness), disabled (40 %), loading (spinner; the label keeps its width). Heights 48 / 56 / 64. | HIG Buttons; M3 Buttons (filled, tonal, text), state layers. |
| **ListRow** | Leading visual, title + caption, trailing value, chevron when it navigates; 56 pt minimum. Groups use `.rows` hairlines. | HIG Lists and tables; M3 Lists. |
| **Chip** | 28 px pill, caption text: status (Today, Done, Missed, Best). | M3 Chips (assist and filter). |
| **SegmentedControl** | Equal segments, 44 px, selected = chalk. Chart range, rest RIR, battery saver, superset A1/A2. | HIG Segmented controls; M3 Segmented buttons. |
| **Sheet** | Bottom sheet with a grabber and two detents (medium 64 %, large 92 %). Drag down to dismiss, drag up to expand; scrim; focus trap; Esc closes; a focused field scrolls clear of the keyboard. | HIG Sheets (detents, grabber); M3 Bottom sheets. |
| **Toast** | One at a time, docked above the tab bar, polite live region, optional action (Update). | M3 Snackbar. |
| **EmptyState** | What the screen will hold, why it matters, the one action. No icon in a box. | M3 Empty states; HIG: help people get started. |
| **ChartFrame** | Label, headline value, segmented range, a legend of only the series that are drawn, the chart or its empty state. | M3 Data visualization. |
| **Tab bar** | Docked, full width, solid, hairline on top, 4 tabs, label under icon. | HIG Tab bars. |
| **Session bar** | The running session docks directly above the tab bar (title, timer, sets, Resume). Hidden on Today, whose main button already resumes it. | HIG: like a now-playing bar; never floating over content. |
| **Large title → compact title** | An IntersectionObserver on the large title fades in a 44 pt compact bar. Nothing is driven by scroll position. | HIG Navigation bars (large titles). |
| **Error boundary** | A designed fallback: what happened, that the data is safe, Reload or Go to Today. | HIG: communicate problems plainly. |

## 4. Screens: the one hero

| Screen | Hero | Primary action |
|---|---|---|
| Today | The day's name (e.g. UPPER A) | Start / Resume |
| Session | The current set's weight and reps (large steppers) | Complete set (one tap); the tempo guide is secondary |
| Rest | The countdown in its ring | Start next set |
| Week | WEEK n | – (rows navigate) |
| Progress | PROGRESS; the 7-day average is the first metric | Save entry |
| History | HISTORY | – (rows open the summary) |
| Settings | SETTINGS | – (grouped rows) |
| Summary | The session's name | Save summary card |

## 5. Set logging (from Apple Fitness, Strong and Hevy)

The workouts are unchanged; only the logging surface changed.
- **Last time beside this time**: the set table shows last session's weight × reps next to today's, and the current-set card says "Last time 35 × 10".
- **Large steppers**: weight and reps in the hero size with 48 px − and + buttons, prefilled from the plan.
- **One-tap complete**: the docked primary button logs the current set instantly (sound and pulse, no stamp, no shake). Each row also has its own check button; done rows open the editor.
- **Live rest timer**: a ring and a large countdown that follows the clock (it survives a reload or a tab switch), ±15 s, the reps-in-reserve control and one row for what is next.

## 6. Native feel

- Safe areas on every bar. Content insets come from the docked bars. Overscroll never shows white (`html` is soot).
- Press feedback within 100 ms (CSS `:active`, no script). No text selection or callout on UI chrome; inputs stay selectable.
- Edge swipe back on pushed pages (left 24 px, 80 px horizontal drag). Every tab keeps its scroll position; a newly pushed page opens at the top.
- The session and its rest timer survive a reload and tab switches. `interactive-widget=resizes-content`, and sheets scroll a focused field into view.
- Haptics on logged sets, rest end and PRs (where the platform supports vibration). 44 pt minimum targets (audited).
- Layouts are audited at 375×667, 390×844 and 430×932, each at 100 % and 130 % text. Reduce Motion turns every movement into a fade or nothing.
- Service worker: a new version offers itself in a toast ("Update"). If it is still waiting when the app goes to the background with no session running, it applies itself there. The version is shown in Settings › About, with "Check for updates".
