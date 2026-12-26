import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { appVersion } from './app-version.mjs';
import { CAME_FROM_SNIPPET } from './seo/came-from.mjs';
import { claritySnippet } from './seo/clarity.mjs';

export default defineConfig(() => ({
  plugins: [
    react(),
    appVersion(),
    // Same first-visit snippet as the SEO pages (features/came-from.md).
    { name: 'came-from', transformIndexHtml: () => [{ tag: 'script', children: CAME_FROM_SNIPPET, injectTo: 'head' }] },
    // Microsoft Clarity, public screens on difai.in only (seo/clarity.mjs).
    { name: 'clarity', transformIndexHtml: () => [{ tag: 'script', children: claritySnippet(true), injectTo: 'head' }] },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL || 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  build: {
    // No source maps in any build: on the web they published the full
    // front-end source (/assets/*.js.map); in the APK they only add weight.
    sourcemap: false,
    target: 'es2022',
    // Clips live outside /assets: the service worker handles that folder, and
    // copies of it already on visitors' devices break video (partial content).
    rollupOptions: { output: { assetFileNames: (f) => `${/\.mp4$/.test(f.name ?? '') ? 'media' : 'assets'}/[name]-[hash][extname]` } },
  },
}));
