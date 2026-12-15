#!/usr/bin/env node
/**
 * Prepare the desktop API sidecar:
 *  1. Bundle server.ts → src-tauri/resources/server.cjs (esbuild, CJS)
 *  2. Copy migration/*.sql → src-tauri/resources/migration/
 *  3. Copy the current Node.js binary → src-tauri/binaries/lumina-server-<target-triple>
 *     (override source with LUMINA_NODE_BIN, target triple with TAURI_TARGET_TRIPLE)
 *
 * The Tauri app spawns that Node binary with server.cjs in production
 * (see src-tauri/src/lib.rs). Dev builds don't use the sidecar.
 */
import { build } from 'esbuild';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const root = process.cwd();
const resourcesDir = path.join(root, 'src-tauri', 'resources');
const binariesDir = path.join(root, 'src-tauri', 'binaries');
const migrationOut = path.join(resourcesDir, 'migration');

function hostTriple() {
  try {
    const out = execSync('rustc -vV', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const match = out.match(/^host:\s*(\S+)/m);
    if (match?.[1]) return match[1].trim();
  } catch {
    // rustc not available on PATH; fall back to Node platform/arch heuristic
  }
  const { platform, arch } = process;
  if (platform === 'darwin') return arch === 'arm64' ? 'aarch64-apple-darwin' : 'x86_64-apple-darwin';
  if (platform === 'win32') return 'x86_64-pc-windows-msvc';
  return arch === 'arm64' ? 'aarch64-unknown-linux-gnu' : 'x86_64-unknown-linux-gnu';
}

const triple = process.env.TAURI_TARGET_TRIPLE || hostTriple();
const isWindowsTarget = triple.includes('windows');

fs.mkdirSync(migrationOut, { recursive: true });
fs.mkdirSync(binariesDir, { recursive: true });

console.log('[sidecar] bundling server.ts -> resources/server.cjs');
await build({
  entryPoints: [path.join(root, 'server.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: path.join(resourcesDir, 'server.cjs'),
  external: ['pg-native', 'vite'],
  logLevel: 'info',
});

const migrationSrc = path.join(root, 'migration');
for (const file of fs.readdirSync(migrationSrc).filter((f) => f.endsWith('.sql'))) {
  fs.copyFileSync(path.join(migrationSrc, file), path.join(migrationOut, file));
  console.log(`[sidecar] copied migration/${file}`);
}

const brainSrc = path.join(root, 'brain');
const brainOut = path.join(resourcesDir, 'brain');
if (fs.existsSync(brainSrc)) {
  fs.mkdirSync(brainOut, { recursive: true });
  for (const file of fs.readdirSync(brainSrc).filter((f) => f.endsWith('.md'))) {
    fs.copyFileSync(path.join(brainSrc, file), path.join(brainOut, file));
    console.log(`[sidecar] copied brain/${file}`);
  }
}

const nodeBin = process.env.LUMINA_NODE_BIN || process.execPath;
const destName = `lumina-server-${triple}${isWindowsTarget ? '.exe' : ''}`;
const dest = path.join(binariesDir, destName);
if (path.resolve(nodeBin) !== path.resolve(dest)) {
  fs.copyFileSync(nodeBin, dest);
}
if (!isWindowsTarget) fs.chmodSync(dest, 0o755);
console.log(`[sidecar] node binary -> binaries/${destName} (from ${nodeBin})`);
console.log('[sidecar] done');
