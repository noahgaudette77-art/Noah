import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// the version shown in Settings: package version, commit and build date
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const sha = (() => { try { return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim(); } catch { return 'dev'; } })();

// Preload the fonts the first screen paints with, so titles never re-flow when the display face arrives.
const CRITICAL_FONTS = [/big-shoulders-display-latin-wght-normal/, /instrument-sans-latin-wdth-normal/, /special-elite-latin-400-normal/, /mr-dafoe-latin-400-normal/];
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

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(`${pkg.version} (${sha})`), __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)) },
  plugins: [
    react(),
    preloadFonts(),
    VitePWA({
      registerType: 'prompt',
      // registered from src/main.tsx: a new version offers itself in a toast, and applies itself while the app is in
      // the background when no session is running (so it is never stale, and never reloads mid-set)
      injectRegister: null,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Tempo — Iron Room',
        short_name: 'Tempo',
        description: 'A 12-month dumbbell program in a 1974 iron gym.',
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
        globPatterns: ['**/*.{js,css,html,woff2,svg}', 'icons/*.png', 'assets/tex/*', 'assets/room/*-2k.webp', 'assets/art/*.{webp,avif}', 'assets/audio/*.mp3'],
        globIgnores: ['**/node_modules/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          // MuscleWiki terms: their videos are never stored, and neither is anything from our token Worker
          { urlPattern: ({ url }) => url.hostname === 'api.musclewiki.com' || url.pathname.startsWith('/mw/'), handler: 'NetworkOnly' },
          // heavy room assets: cached on first use, so a second visit and the gym are offline-ready
          { urlPattern: ({ url }) => /\/assets\/(room\/.*-4k\.webp|art\/.*\.(mp4|webm)|props\/.*\.glb|ph\/.*)$/.test(url.pathname), handler: 'CacheFirst', options: { cacheName: 'room-heavy', expiration: { maxEntries: 60 } } },
        ],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 800 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
