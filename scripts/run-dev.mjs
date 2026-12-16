#!/usr/bin/env node
/**
 * Smart dev entrypoint for `npm run dev`:
 * - On a desktop machine (Windows/macOS/desktop Linux) without `--host`,
 *   launches `tauri dev` directly so pulling updates locally works with
 *   `npm run dev` out of the box.
 * - In headless preview containers (e.g. when `--host` is passed or no
 *   display server is available on Linux), runs `tsx server.ts` directly
 *   with Vite middleware on port 3000 so the preview server boots cleanly.
 */
import { spawn } from 'child_process';
import path from 'path';

const rawArgs = process.argv.slice(2);
const hasHostFlag = rawArgs.some((arg) => arg === '--host' || arg.startsWith('--host='));
const isHeadlessLinux =
  process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;

const usePreviewServer = hasHostFlag || isHeadlessLinux;

const cmdArgs = usePreviewServer
  ? ['--import', 'tsx', path.join(process.cwd(), 'server.ts'), ...rawArgs]
  : [path.join(process.cwd(), 'node_modules', '@tauri-apps', 'cli', 'tauri.js'), 'dev', ...rawArgs];

const child = spawn(process.execPath, cmdArgs, {
  stdio: 'inherit',
  env: process.env,
});

const forwardSignal = (signal) => {
  try {
    child.kill(signal);
  } catch {
    // already exited
  }
};

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

child.on('error', (err) => {
  console.error(`[run-dev] Failed to launch dev process: ${err.message}`);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
