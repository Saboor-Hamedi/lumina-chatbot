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
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: false,
    watch: {
      ignored: ['**/src-tauri/**', '**/.env', '**/.env.*'],
    },
  },
});
