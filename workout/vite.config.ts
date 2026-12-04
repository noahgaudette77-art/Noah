import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';

// Preload the fonts the first screen paints with, so titles never re-flow when the display face arrives.
// The three families of the system (latin only): Bodoni Moda for titles and numerals, Instrument Sans for the interface, Martian Mono for data.
// Two, not three: the first screen is the wordmark and its two controls. Martian Mono is for data and is asked for
// when the first figure is drawn, after the first screen.
const CRITICAL_FONTS = [/bodoni-moda-latin-opsz-normal/, /instrument-sans-latin-wdth-normal/];
const preloadFonts = (): Plugin => ({
  name: 'preload-critical-fonts',
  transformIndexHtml: {
    order: 'post',
    handler(_html, ctx) {
      if (!ctx.bundle) return [];
      return Object.keys(ctx.bundle).filter((f) => f.endsWith('.woff2') && CRITICAL_FONTS.some((r) => r.test(f)))
        .map((f) => ({ tag: 'link', attrs: { rel: 'preload', href: f, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head' as const }));
    },
  },
});

// index.html carries its own first paint: the launch mark, inlined, on soot (tools/gen-boot.mjs). A stylesheet in
// <head> would hold that paint back until it has loaded, so the app's stylesheet is moved to the end of <body>:
// the mark paints as soon as the document arrives, and the app (a module script, which waits for stylesheets)
// still never renders unstyled.
const paintFirst = (): Plugin => ({
  name: 'launch-mark-paints-first',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      const links: string[] = [];
      const head = html.replace(/[ \t]*<link rel="stylesheet"[^>]*>\n?/g, (tag) => { links.push(tag.trim()); return ''; });
      return links.length ? head.replace('</body>', `  ${links.join('\n    ')}\n  </body>`) : html;
    },
  },
});

export default defineConfig({
  base: './',
  plugins: [
    react(),
    preloadFonts(),
    paintFirst(),
    VitePWA({
      registerType: 'autoUpdate',
      // registered from src/main.tsx so a new version reloads the page by itself (no stale copy)
      injectRegister: null,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'N/G12 Iron Room',
        short_name: 'Iron Room',
        description: 'A 12-month dumbbell fat-loss and muscle program with animated exercise demos.',
        theme_color: '#0D0B09',
        background_color: '#0D0B09',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // precache the app shell, fonts, textures, phone-size rooms, posters and sounds (small, needed offline)
        // fonts: the latin files only (the other scripts' subsets load on demand and are never needed here)
        globPatterns: ['**/*.{js,css,html,svg}', 'assets/*-latin-{opsz,wdth,wght,400}-normal-*.woff2', 'icons/*.png', 'assets/tex/*', 'assets/room/*-2k.webp', 'assets/art/*.{webp,avif}', 'assets/audio/*.mp3', 'assets/coldopen/*.{webp,mp4,mp3,glb}', 'assets/coldopen/*/*.mp3', 'assets/ph/studio_small_09_env.webp'],
        globIgnores: ['**/node_modules/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          // MuscleWiki terms: their videos are never stored, and neither is anything from our token Worker
          { urlPattern: ({ url }) => url.hostname === 'api.musclewiki.com' || url.pathname.startsWith('/mw/'), handler: 'NetworkOnly' },
          // heavy room assets: cached on first use, so a second visit and the gym are offline-ready
          { urlPattern: ({ url }) => /\/assets\/(room\/.*-4k\.webp|art\/.*\.(mp4|webm)|coldopen\/.*\.webm|props\/.*\.glb|ph\/.*)$/.test(url.pathname), handler: 'CacheFirst', options: { cacheName: 'room-heavy', expiration: { maxEntries: 60 } } },
        ],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 800 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
