import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { appVersion } from './app-version.mjs';

export default defineConfig(({ mode }) => ({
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
    // The Android build ships dist/ inside the APK; maps would just add weight.
    sourcemap: mode !== 'mobile',
    target: 'es2022',
  },
}));
