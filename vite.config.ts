/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Serve the production security headers from vercel.json in `vite preview`, so the E2E suite runs
// under the same strict CSP as the deployed site and fails on any violation.
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const securityHeaders = Object.fromEntries(
  (vercel.headers.find((h) => h.source === '/(.*)')?.headers ?? [])
    .filter((h) => h.key !== 'Strict-Transport-Security')
    .map((h) => [
      h.key,
      h.value.replace(' upgrade-insecure-requests', '').replace('; upgrade-insecure-requests', ''),
    ]),
);

export default defineConfig({
  plugins: [react()],
  server: { port: 5402, strictPort: true },
  preview: { port: 5402, strictPort: true, headers: securityHeaders },
  build: {
    target: 'es2022',
    // Never inline assets as data: URIs; the CSP only allows fonts and images from 'self'.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          dexie: ['dexie'],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    coverage: { include: ['src/domain/**'], exclude: ['src/domain/**/*.test.ts'] },
  },
});
