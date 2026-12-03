/** @type {import('tailwindcss').Config} */
// NOIR tokens (DESIGN.md). Legacy names (void, chalk, ember, amber, ink…) are remapped onto one palette.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // NOIR (DESIGN.md): one warm black, bone white, one red. Legacy names map onto it so every screen agrees.
        soot: '#0B0A09',
        pit: '#131210',
        iron: '#1B1917',
        steelline: '#2A2724',
        concrete: '#8E877C',
        chalk: '#ECE6DB',
        ash: '#BDB6AA',
        amber: { DEFAULT: '#E2383F', core: '#F06A6F', ink: '#0B0A09', deep: '#7A1418' },
        rust: { DEFAULT: '#7A1418', hi: '#E2383F' },
        brick: '#3A1A18',
        cream: '#EDE3CC',
        ink: { DEFAULT: '#ECE6DB', faded: '#A39C90' },
        stamp: '#E2383F',
        red: { DEFAULT: '#E2383F', hi: '#F06A6F', deep: '#7A1418' },
        void: '#0B0A09',
        carbon: '#0F0E0D',
        graphite: '#131210',
        slate: '#2A2724',
        steel: '#2A2724',
        smoke: '#8E877C',
        ember: { DEFAULT: '#E2383F', hi: '#F06A6F', ink: '#0B0A09', deep: '#7A1418' },
        rim: '#BDB6AA',
        good: '#A9C9A4',
        caution: '#D9A45B',
      },
      fontFamily: {
        display: ['"Bodoni Moda Variable"', '"Bodoni 72"', 'Didot', 'Georgia', 'serif'],
        serif: ['"Bodoni Moda Variable"', '"Bodoni 72"', 'Didot', 'Georgia', 'serif'],
        stencil: ['"Instrument Sans Variable"', 'system-ui', 'sans-serif'],
        typed: ['"Instrument Sans Variable"', 'system-ui', 'sans-serif'],
        sans: ['"Instrument Sans Variable"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', '"SF Mono"', 'Menlo', 'monospace'],
      },
      boxShadow: {
        lit: 'inset 0 0 0 1px rgba(236,230,219,0.07)',
        float: '0 30px 80px -20px rgba(0,0,0,0.9), inset 0 0 0 1px rgba(236,230,219,0.08)',
        ember: 'none',
        paper: 'inset 0 0 0 1px rgba(236,230,219,0.07)',
      },
      borderRadius: { plate: '6px', paper: '18px' },
      transitionTimingFunction: { snap: 'cubic-bezier(0.2, 0, 0, 1)', decel: 'cubic-bezier(0.05, 0.7, 0.1, 1)', accel: 'cubic-bezier(0.3, 0, 0.8, 0.15)' },
    },
  },
  plugins: [],
};
