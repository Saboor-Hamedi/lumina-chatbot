#!/usr/bin/env node
/**
 * Dev launcher for the desktop app: starts the local API server
 * (server.ts on :3000) and the Vite frontend (:5173) together.
 * Tauri's beforeDevCommand runs this; Ctrl+C stops both.
 * Spawns Node directly (no npx shims) so shutdown is reliable on
 * Windows, macOS, and Linux alike.
 */
import { execSync, spawn, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const children = [];
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    try {
      child.kill();
    } catch {
      // already gone
    }
  }
  process.exit(code);
}

function run(label, args, extraEnv = {}) {
  const child = spawn(process.execPath, args, {
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  children.push(child);
  child.on('error', (err) => {
    console.error(`[dev] failed to start ${label}: ${err.message}`);
    shutdown(1);
  });
  child.on('exit', (code) => {
    if (!shuttingDown) shutdown(code ?? 0);
  });
  return child;
}

const fromRoot = (...parts) => path.join(process.cwd(), ...parts);

function detectRustHostTriple() {
  try {
    const out = execSync('rustc -vV', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const match = out.match(/^host:\s*(\S+)/m);
    if (match?.[1]) return match[1].trim();
  } catch {
    // ignore
  }
  const { platform, arch } = process;
  if (platform === 'darwin') return arch === 'arm64' ? 'aarch64-apple-darwin' : 'x86_64-apple-darwin';
  if (platform === 'win32') return 'x86_64-pc-windows-msvc';
  return arch === 'arm64' ? 'aarch64-unknown-linux-gnu' : 'x86_64-unknown-linux-gnu';
}

// Tauri's build script validates externalBin + resources even in dev mode.
// Ensure they exist for the active Rust host triple (fast no-op when present).
{
  const triple = process.env.TAURI_TARGET_TRIPLE || detectRustHostTriple();
  const ext = triple.includes('windows') ? '.exe' : '';
  const sidecarBin = fromRoot('src-tauri', 'binaries', `lumina-server-${triple}${ext}`);
  const sidecarScript = fromRoot('src-tauri', 'resources', 'server.cjs');
  if (!fs.existsSync(sidecarBin) || !fs.existsSync(sidecarScript)) {
    console.log(`[dev] preparing missing Tauri sidecar assets for ${triple}...`);
    const res = spawnSync(process.execPath, [fromRoot('scripts', 'prepare-sidecar.mjs')], {
      stdio: 'inherit',
    });
    if (res.status !== 0) process.exit(res.status ?? 1);
  }
}

console.log('[dev] Lumina Chatbot');
console.log('[dev]   frontend : http://127.0.0.1:5173');
console.log('[dev]   API      : http://127.0.0.1:3000 (local sidecar server)');
console.log('[dev] No database yet? That is fine — open Settings → Migration & Database in the app to create one.');

// Local API server: `node --import tsx server.ts`
run('api server', ['--import', 'tsx', fromRoot('server.ts')], { LUMINA_API_ONLY: '1' });
// Frontend: Vite dev server on 127.0.0.1:5173 (see vite.config.ts)
run('vite frontend', [fromRoot('node_modules', 'vite', 'bin', 'vite.js'), '--port', '5173', '--strictPort']);

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
