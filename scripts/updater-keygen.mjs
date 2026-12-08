#!/usr/bin/env node
/**
 * Generate the Tauri updater signing keypair (one-time setup).
 *
 *   npm run updater:keygen
 *
 * Writes ~/.tauri/lumina.key (+ .pub). Then:
 *  1. Add the private key contents as GitHub secret TAURI_SIGNING_PRIVATE_KEY
 *  2. Add TAURI_SIGNING_PRIVATE_KEY_PASSWORD only if you set a password
 *     (TAURI_KEY_PASSWORD env var when running this script; default: none)
 *  3. `npm run publish -- patch --push` injects the public key + release
 *     endpoint into src-tauri/tauri.conf.json automatically.
 * Keep the private key backed up — anyone with it can sign fake updates.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const keyPath =
  process.env.TAURI_KEY_PATH || path.join(os.homedir(), '.tauri', 'lumina.key');
fs.mkdirSync(path.dirname(keyPath), { recursive: true });

const password = process.env.TAURI_KEY_PASSWORD || '';
const args = ['tauri', 'signer', 'generate', '-w', keyPath, '-f', '--ci'];
if (password) args.push('-p', password);

const result = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', args, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (result.status !== 0) process.exit(result.status ?? 1);

console.log(`
Updater keypair ready:
  private key : ${keyPath}
  public key  : ${keyPath}.pub

Next steps:
  1. GitHub repo → Settings → Secrets → Actions:
       TAURI_SIGNING_PRIVATE_KEY          = contents of the .key file
       TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ${password ? '(your password)' : '(only if you set TAURI_KEY_PASSWORD)'}
  2. npm run publish -- patch --push
`);
