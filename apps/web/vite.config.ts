import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { appVersion } from './app-version.mjs';

export default defineConfig(() => ({
  plugins: [react(), appVersion()],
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
  },
}));
