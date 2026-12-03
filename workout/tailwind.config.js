/** @type {import('tailwindcss').Config} */
// DAYBREAK tokens: indigo night, warm white type, one dawn accent, and a living sky coloured by the day.
// Legacy names (void, chalk, ember, amber, red, ink…) are remapped onto this palette so every screen agrees.
const ACCENT = { DEFAULT: '#FF8A4C', hi: '#FFA66E', ink: '#1A1024', deep: '#4A2414' };
const NIGHT = '#12152B', S1 = '#1B1F3B', S2 = '#252A4D', S3 = '#313761';
const BONE = '#F7F2EC', BONE2 = '#B3B6D1', BONE3 = '#8A8FB3';
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        soot: NIGHT,
        pit: S1,
        iron: S2,
        steelline: S3,
        concrete: BONE3,
        chalk: BONE,
        ash: BONE2,
        amber: { ...ACCENT, core: ACCENT.hi },
        rust: { DEFAULT: ACCENT.deep, hi: ACCENT.DEFAULT },
        brick: S3,
        cream: '#EDE3CC', // the TV's paper
        ink: { DEFAULT: BONE, faded: BONE2 },
        stamp: ACCENT.DEFAULT,
        red: ACCENT, // "red" was the old accent: it is now the volt accent
        accent: ACCENT,
        alert: { DEFAULT: '#FF5D6E', hi: '#FF7A88' },
        move: '#FF6B7A',
        sky: { DEFAULT: '#8C9BFF' },
        void: NIGHT,
        carbon: NIGHT,
        graphite: S1,
        slate: S3,
        steel: S3,
        smoke: BONE3,
        ember: ACCENT,
        rim: BONE2,
        good: '#5FE0A0',
        caution: '#FFC857',
      },
      fontFamily: {
        display: ['"Archivo Variable"', 'system-ui', 'sans-serif'],
        serif: ['"Archivo Variable"', 'system-ui', 'sans-serif'],
        stencil: ['"Archivo Variable"', 'system-ui', 'sans-serif'],
        typed: ['"Archivo Variable"', 'system-ui', 'sans-serif'],
        sans: ['"Archivo Variable"', 'system-ui', 'Segoe UI', 'sans-serif'],
        mono: ['"Archivo Variable"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        lit: 'none',
        float: '0 24px 60px -20px rgba(6,8,24,0.9)',
        ember: 'none',
        paper: 'none',
      },
      borderRadius: { plate: '10px', paper: '22px' },
      transitionTimingFunction: { snap: 'cubic-bezier(0.2, 0, 0, 1)', decel: 'cubic-bezier(0.05, 0.7, 0.1, 1)', accel: 'cubic-bezier(0.3, 0, 0.8, 0.15)' },
    },
  },
  plugins: [],
};
