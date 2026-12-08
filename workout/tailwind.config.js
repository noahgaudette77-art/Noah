/** @type {import('tailwindcss').Config} */
// IRON ROOM tokens (DESIGN.md sections 1 to 3). One room, one lamp, one cut.
// The values are mirrored as CSS variables in src/styles/index.css; no other colours exist.
const AMBER = { DEFAULT: '#FF9A2E', core: '#FFD45A', deep: '#9A3D14' };
const SOOT = '#0D0B09', PIT = '#1A1714', IRON = '#2A2622', STEEL = '#3A342D';
const BONE = '#EEE9DE', CONCRETE = '#B5AEA2', DIM = '#8F887D';
const CUT = '#FF2A2F';
// ink flips to bone inside a dark `.print` (the form card), so it is a variable
const INK = { DEFAULT: 'rgb(var(--ink-rgb) / <alpha-value>)', faded: 'rgb(var(--ink-faded-rgb) / <alpha-value>)' };
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // Tailwind's defaults for its transform, ring, shadow and filter variables are written on the elements that use
  // those utilities, not on every element and pseudo-element (`*, ::before, ::after`): fifty custom properties on
  // each of a page's few hundred elements made every page's first style pass (inside its cut) half as long again.
  experimental: { optimizeUniversalDefaults: true },
  theme: {
    extend: {
      colors: {
        soot: SOOT, pit: PIT, iron: IRON, steel: STEEL,
        bone: BONE, concrete: CONCRETE, dim: DIM,
        'bone-hi': '#FFFAF0', 'bone-2': '#E2DBCC',
        amber: AMBER,
        ink: INK,
        blood: { DEFAULT: '#B3121B', deep: '#8A0611', dark: '#4A0006' },
        cut: CUT,
        brick: '#7A3B2A', rust: '#9C4A22',
        line: 'rgb(238 233 222 / 0.08)', 'line-2': 'rgb(238 233 222 / 0.14)',
        cream: '#EDE3CC', // the TV's paper (src/demo only)
        // Older names, kept alive as aliases onto the palette. New code uses the names above.
        void: SOOT, carbon: SOOT, graphite: PIT, slate: STEEL, steelline: STEEL,
        chalk: BONE, ash: CONCRETE, smoke: DIM,
        accent: AMBER, red: AMBER, ember: AMBER, stamp: AMBER,
        alert: CUT,
      },
      fontFamily: {
        // the sports-app lettering, as the CSS tokens in src/styles/index.css (--display, --sans, --mono)
        display: ['"Inter Tight Variable"', '"SF Pro Display"', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['"Inter Variable"', '"SF Pro Text"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['"Inter Variable"', '"SF Pro Text"', 'system-ui', 'sans-serif'],
        // older keys
        serif: ['"Bodoni Moda Variable"', '"Bodoni 72"', 'Didot', 'Georgia', 'serif'],
        stencil: ['"Instrument Sans Variable"', 'system-ui', 'sans-serif'],
        typed: ['"Instrument Sans Variable"', 'system-ui', 'sans-serif'],
      },
      borderRadius: { s: '10px', m: '16px', l: '28px' },
      boxShadow: {
        // depth is light, not shadow: a top-light edge and a hairline
        lit: 'inset 0 1px 0 rgb(255 212 90 / 0.07), inset 0 0 0 1px rgb(238 233 222 / 0.08)',
        lamp: '0 10px 36px -12px rgb(255 154 46 / 0.55)',
      },
      transitionDuration: { instant: '90ms', fast: '160ms', base: '260ms', slow: '480ms' },
      transitionTimingFunction: {
        cut: 'cubic-bezier(0.83, 0, 0.17, 1)', weight: 'cubic-bezier(0.22, 1, 0.36, 1)', lift: 'cubic-bezier(0.64, 0, 0.78, 0)',
      },
    },
  },
  plugins: [],
};
