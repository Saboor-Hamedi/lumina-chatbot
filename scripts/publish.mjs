#!/usr/bin/env node
/**
 * Lumina Chatbot release script — `npm run publish` handles everything:
 *
 *   npm run publish                       # bump patch + typecheck + build
 *   npm run publish -- minor --push       # …and commit, tag, push
 *   npm run publish -- 1.2.0 --push      # explicit version
 *   npm run publish -- patch --dry-run   # print the plan, change nothing
 *
 * With --push it also injects the updater public key and the GitHub
 * Releases endpoint into src-tauri/tauri.conf.json, commits the version
 * bump, tags `v<version>` and pushes — which triggers
 * .github/workflows/release.yml to build signed installers + updater
 * artifacts for Windows, macOS (arm64 + x64) and Linux. Installed apps
 * then silently check for the update and show an Update button in the
 * titlebar and in Settings.
 *
 * One-time setup (updater signing key): `npm run updater:keygen`
 * Flags: --push commit/tag/push · --skip-checks skip lint+build · --dry-run
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';

const root = process.cwd();
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const push = args.includes('--push') && !dryRun;
const skipChecks = args.includes('--skip-checks');
const versionArg = args.find((a) => !a.startsWith('--')) || 'patch';

const pkgPath = path.join(root, 'package.json');
const tauriConfPath = path.join(root, 'src-tauri', 'tauri.conf.json');
const cargoTomlPath = path.join(root, 'src-tauri', 'Cargo.toml');
const VERSION_FILES = ['package.json', 'src-tauri/tauri.conf.json', 'src-tauri/Cargo.toml'];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function bumpVersion(current, releaseType) {
  if (/^\d+\.\d+\.\d+$/.test(releaseType)) return releaseType;
  const [major, minor, patch] = current.split('.').map(Number);
  if (releaseType === 'major') return `${major + 1}.0.0`;
  if (releaseType === 'minor') return `${major}.${minor + 1}.0`;
  if (releaseType === 'patch') return `${major}.${minor}.${patch + 1}`;
  console.error(`Unknown version bump "${releaseType}". Use patch | minor | major | x.y.z`);
  process.exit(1);
}

function run(command, commandArgs, { shell = false } = {}) {
  const result = spawnSync(command, commandArgs, {
    stdio: 'inherit',
    shell,
    cwd: root,
  });
  return result.status ?? 1;
}

function npmRun(script) {
  return run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', script], {
    shell: process.platform === 'win32',
  });
}

function git(commandArgs) {
  return run('git', commandArgs);
}

function gitOutput(commandArgs) {
  const result = spawnSync('git', commandArgs, { cwd: root, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : '';
}

/** Updater public key: env override, else the .pub file next to the private key. */
function resolvePublicKey() {
  if (process.env.TAURI_UPDATER_PUBLIC_KEY) return process.env.TAURI_UPDATER_PUBLIC_KEY.trim();
  const keyPath =
    process.env.TAURI_KEY_PATH || path.join(os.homedir(), '.tauri', 'lumina.key');
  const pubPath = `${keyPath}.pub`;
  if (fs.existsSync(pubPath)) return fs.readFileSync(pubPath, 'utf8').trim();
  return null;
}

/** GitHub Releases updater endpoint from the origin remote, if it is GitHub. */
function resolveUpdaterEndpoint() {
  const remote = gitOutput(['remote', 'get-url', 'origin']);
  const match = remote.match(/github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/);
  if (!match) return null;
  return `https://github.com/${match[1]}/${match[2]}/releases/latest/download/latest.json`;
}

const pkg = readJson(pkgPath);
const nextVersion = bumpVersion(pkg.version || '1.0.0', versionArg);
console.log(`Lumina Chatbot release → v${nextVersion}${dryRun ? ' (dry-run)' : ''}`);

const publicKey = resolvePublicKey();
const endpoint = push ? resolveUpdaterEndpoint() : null;

if (push && !publicKey) {
  console.error(`
No Tauri updater public key found. One-time setup first:

  npm run updater:keygen

Then add the generated private key as the GitHub Actions secret
TAURI_SIGNING_PRIVATE_KEY (repo → Settings → Secrets → Actions),
and re-run: npm run publish -- ${versionArg} --push
`);
  process.exit(1);
}

if (push) {
  const dirty = gitOutput(['status', '--porcelain']);
  if (dirty) {
    console.error('Working tree is dirty — commit or stash everything before publishing:\n');
    console.error(dirty);
    process.exit(1);
  }
}

if (!skipChecks && !dryRun) {
  console.log('\n[checks] npm run lint');
  if (npmRun('lint') !== 0) process.exit(1);
  console.log('\n[checks] npm run build');
  if (npmRun('build') !== 0) process.exit(1);
}

if (dryRun) {
  console.log(`\n[dry-run] would bump ${pkg.version} → ${nextVersion} in:`);
  for (const f of VERSION_FILES) console.log(`  - ${f}`);
  console.log(`[dry-run] updater public key: ${publicKey ? 'found (would be injected)' : 'NOT FOUND — run: npm run updater:keygen'}`);
  console.log(`[dry-run] updater endpoint:   ${resolveUpdaterEndpoint() ?? 'not a GitHub remote'}`);
  console.log(`[dry-run] --push:             ${args.includes('--push') ? 'commit + tag v' + nextVersion + ' + push (triggers release.yml)' : 'no'}`);
  process.exit(0);
}

// --- Bump versions (package.json, tauri.conf.json, Cargo.toml) -------------
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

const tauriConf = readJson(tauriConfPath);
tauriConf.version = nextVersion;
tauriConf.plugins = tauriConf.plugins || {};
tauriConf.plugins.updater = tauriConf.plugins.updater || {};
if (publicKey) {
  tauriConf.plugins.updater.pubkey = publicKey;
  console.log('[updater] public key injected into tauri.conf.json');
} else {
  console.warn('[updater] WARNING: no public key found — updates will not work until `npm run updater:keygen` + publish --push.');
}
if (endpoint) {
  tauriConf.plugins.updater.endpoints = [endpoint];
  console.log(`[updater] endpoint set to ${endpoint}`);
}
fs.writeFileSync(tauriConfPath, `${JSON.stringify(tauriConf, null, 2)}\n`);

const cargoToml = fs.readFileSync(cargoTomlPath, 'utf8');
fs.writeFileSync(
  cargoTomlPath,
  cargoToml.replace(/^version\s*=\s*"[^"]+"/m, `version = "${nextVersion}"`)
);

console.log(`\nBumped lumina-chatbot to v${nextVersion}`);

// --- Commit, tag, push (triggers the cross-platform release workflow) -----
if (push) {
  if (git(['add', ...VERSION_FILES]) !== 0) process.exit(1);
  if (git(['commit', '-m', `chore(release): v${nextVersion}`]) !== 0) process.exit(1);
  if (git(['tag', '-a', `v${nextVersion}`, '-m', `Release v${nextVersion}`]) !== 0) process.exit(1);
  if (git(['push', 'origin', 'HEAD', '--follow-tags']) !== 0) process.exit(1);
  console.log(`
Tag v${nextVersion} pushed. .github/workflows/release.yml now builds signed installers
for Windows, macOS (arm64 + x64) and Linux, plus updater artifacts (latest.json).

Installed apps check silently in the background; when this update is ready users see
an Update button in the titlebar (and under Settings → App Update) — one click
downloads, installs and restarts.
`);
} else {
  console.log(`\nTo ship it:  npm run publish -- ${versionArg} --push`);
}
