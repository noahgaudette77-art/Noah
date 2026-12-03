# FREEZE — Tempo polish pass

Frozen on tag `pre-polish` (commit 053a8de). The polish pass may change craft (timing, easing, choreography,
rendering, performance, platform finish) but never anything below. `node polish/freeze.mjs check` proves it.

## 1. Colours (every value and token)

CSS tokens on `:root` (`src/styles/index.css`):

```css
:root {
  color-scheme: dark;
  --soot: #0D0B09; --pit: #1A1714; --iron: #2A2622; --steelline: #3A342D;
  --concrete: #A39C90; --chalk: #F4EFE4; --ash: #C9C1B4;
  /* gym red (racks and benches in a 1980s gym); the token names stay for continuity */
  --amber: #E8862F; --amber-core: #F2B04A; --amber-ink: #FFF4E6; --amber-deep: #9A3D14;
  --rust: #9C4A22; --rust-hi: #D9622F; --brick: #7A3B2A;
  --cream: #EDE3CC; --ink: #1E1A15; --ink-faded: #5E554A; --stamp: #B5482A;
  /* legacy names used across screens */
  --void: var(--soot); --smoke: var(--concrete); --ember: var(--amber); --ember-ink: var(--amber-ink);
  --safe-t: env(safe-area-inset-top, 0px); --safe-b: env(safe-area-inset-bottom, 0px);
  --safe-l: env(safe-area-inset-left, 0px); --safe-r: env(safe-area-inset-right, 0px);
  --paper: url('/assets/tex/paper-cream.webp');
  --grain-img: url('/assets/tex/grain.webp');
  --paint-mask: url('/assets/tex/paint-mask.png');
  /* lamp flicker: 1 = steady; the cold open and an idle timer dip it briefly */
  --lamp: 1;
}
```

Tailwind palette (`tailwind.config.js`):

```js
      colors: {
        soot: '#0D0B09',
        pit: '#1A1714',
        iron: '#2A2622',
        steelline: '#3A342D',
        concrete: '#A39C90',
        chalk: '#F4EFE4',
        amber: { DEFAULT: '#E8862F', core: '#F2B04A', ink: '#FFF4E6', deep: '#9A3D14' },
        rust: { DEFAULT: '#9C4A22', hi: '#D9622F' },
        brick: '#7A3B2A',
        cream: '#EDE3CC',
        ink: { DEFAULT: '#1E1A15', faded: '#5E554A' },
        stamp: '#B5482A',
        // legacy names, remapped
        void: '#0D0B09',
        carbon: '#14110E',
        graphite: '#1A1714',
        slate: '#2A2622',
        steel: '#3A342D',
        ash: '#C9C1B4',
        smoke: '#A39C90',
        ember: { DEFAULT: '#E8862F', hi: '#F2B04A', ink: '#FFF4E6', deep: '#9A3D14' },
        rim: '#C9C1B4',
        good: '#B9D6A0',
        caution: '#E8862F',
      },
```

Every colour literal in source (233 values: hex, rgb/rgba, hsl, including every gradient stop, overlay alpha
and lamp-glow hue) plus every Tailwind colour/alpha class (99) is recorded in `polish/freeze/facts.json`.
The check fails if a single one is added or removed. A second check compares the colours, overlay opacities and
blend modes the browser actually renders on all 33 captured screens (`polish/baseline/computed.json`).

## 2. Type

Big Shoulders Display (display, stencil, retro titles), Special Elite (labels, typed), Instrument Sans (body),
VT323 (video OSD), Mr Dafoe (sunset logo). Sizes, weights, casing and letter-spacing frozen; checked per screen
via computed `font` tuples. Allowed: tabular numerals, `text-wrap: balance`, optical alignment, metric overrides.

## 3. Layout

Screens, zones, component order and positions. Static captures (`polish/baseline/*.png`, 3 sizes x 11 states at 3x)
must pixel-match; any difference is explained in POLISH.md. Optical fixes of 2 px or less are logged.

## 4. Workouts and data

`src/data/**` and `src/logic/**` (exercises, sets, reps, tempo, cues, order, plan numbers, calculations, storage
schema `tempo.v1` version 1) must have zero diff. localStorage keys frozen: tempo.date, tempo.posters.seen, tempo.punched, tempo.reset.2026-11-28, tempo.tally.seen, tempo.v1.

## 5. Video and demo media

`src/demo/**` (MuscleWiki player, frame, controls, filters, cue cards), `src/lib/mw.ts`, `server/` (Cloudflare Worker),
and the video-frame CSS rules (`.mtv-*`, `.vhs-*`, `.tv-*`, `.film-*`, `.sunset-script`, hash `d42941b9a0c412ee`).
Motion may happen around the player, never on it.

## 6. Generated assets

Everything already in `public/` (photos, posters, textures, GLBs, audio, icons) and `tools/assets/`: no modify,
delete or rename. Audio polish happens at playback (gain, fades) — files untouched.

## 7. Copy

Wording frozen; every screen's text is compared with `polish/baseline/text.json`. Wording ideas go to POLISH.md.

## 8. Features and dependencies

No new features, screens or settings. New dependencies: none.
