/** @type {import('tailwindcss').Config} */
// CLEAN tokens (DESIGN.md): pure black, graphite cards, white type, one volt accent, three metric colours.
// Legacy names (void, chalk, ember, amber, red, ink…) are remapped onto this palette so every screen agrees.
const ACCENT = { DEFAULT: '#C6F24E', hi: '#D9FF73', ink: '#0A0A0A', deep: '#2B3510' };
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        soot: '#000000',
        pit: '#131315',
        iron: '#1D1D20',
        steelline: '#2A2A2E',
        concrete: '#8A8A91',
        chalk: '#F5F5F7',
        ash: '#A1A1A6',
        amber: { ...ACCENT, core: ACCENT.hi },
        rust: { DEFAULT: ACCENT.deep, hi: ACCENT.DEFAULT },
        brick: '#2A2A2E',
        cream: '#EDE3CC', // the TV's paper
        ink: { DEFAULT: '#F5F5F7', faded: '#A1A1A6' },
        stamp: ACCENT.DEFAULT,
        red: ACCENT, // "red" was the old accent: it is now the volt accent
        accent: ACCENT,
        alert: { DEFAULT: '#FF5D55', hi: '#FF7A73' },
        move: '#FF4F6E',
        sky: { DEFAULT: '#4CC9FF' },
        void: '#000000',
        carbon: '#0A0A0B',
        graphite: '#131315',
        slate: '#2A2A2E',
        steel: '#2A2A2E',
        smoke: '#8A8A91',
        ember: ACCENT,
        rim: '#A1A1A6',
        good: '#5FE08F',
        caution: '#FFB547',
      },
      fontFamily: {
        display: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', '"Inter Variable"', 'system-ui', 'sans-serif'],
        serif: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', '"Inter Variable"', 'system-ui', 'sans-serif'],
        stencil: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"Inter Variable"', 'system-ui', 'sans-serif'],
        typed: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"Inter Variable"', 'system-ui', 'sans-serif'],
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"Inter Variable"', 'system-ui', 'Segoe UI', 'sans-serif'],
        mono: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"Inter Variable"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        lit: 'none',
        float: '0 24px 60px -20px rgba(0,0,0,0.9)',
        ember: 'none',
        paper: 'none',
      },
      borderRadius: { plate: '10px', paper: '22px' },
      transitionTimingFunction: { snap: 'cubic-bezier(0.2, 0, 0, 1)', decel: 'cubic-bezier(0.05, 0.7, 0.1, 1)', accel: 'cubic-bezier(0.3, 0, 0.8, 0.15)' },
    },
  },
  plugins: [],
};
