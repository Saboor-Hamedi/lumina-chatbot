import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// Desktop-first: Vite serves only the frontend in dev (Tauri loads it on
// :5173 and ships the production `dist/` inside the app). All `/api` calls
// are proxied to the local API server (server.ts / sidecar) on :3000.
export default defineConfig({
  clearScreen: false,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**', '**/.env', '**/.env.*'],
    },
    proxy: {
      '/api': 'http://127.0.0.1:3000',
    },
  },
});
