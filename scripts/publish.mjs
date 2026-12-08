#!/usr/bin/env node
/**
 * Lumina Chatbot Release & Publish Script (`npm run publish`)
 * Synchronizes semver across package.json, src-tauri/tauri.conf.json, and src-tauri/Cargo.toml,
 * then prints or executes the Git tag push that triggers `.github/workflows/release.yml`.
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const root = process.cwd();
const arg = process.argv[2] || 'patch';

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function bumpVersion(current, releaseType) {
  if (/^\d+\.\d+\.\d+$/.test(releaseType)) return releaseType;
  const [major, minor, patch] = current.split('.').map(Number);
  if (releaseType === 'major') return `${major + 1}.0.0`;
  if (releaseType === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

const pkgPath = path.join(root, 'package.json');
const tauriConfPath = path.join(root, 'src-tauri', 'tauri.conf.json');
const cargoTomlPath = path.join(root, 'src-tauri', 'Cargo.toml');

const pkg = readJson(pkgPath);
const nextVersion = bumpVersion(pkg.version || '1.0.0', arg);

pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

if (fs.existsSync(tauriConfPath)) {
  const tauriConf = readJson(tauriConfPath);
  tauriConf.version = nextVersion;
  fs.writeFileSync(tauriConfPath, `${JSON.stringify(tauriConf, null, 2)}\n`);
}

if (fs.existsSync(cargoTomlPath)) {
  const cargo = fs.readFileSync(cargoTomlPath, 'utf8');
  const updated = cargo.replace(/^version\s*=\s*"[^"]+"/m, `version = "${nextVersion}"`);
  fs.writeFileSync(cargoTomlPath, updated);
}

console.log(`Bumped lumina-chatbot to v${nextVersion}`);

if (process.argv.includes('--push')) {
  execSync(`git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml`, { stdio: 'inherit' });
  execSync(`git commit -m "chore(release): v${nextVersion}"`, { stdio: 'inherit' });
  execSync(`git tag -a v${nextVersion} -m "Release v${nextVersion}"`, { stdio: 'inherit' });
  execSync(`git push origin HEAD --follow-tags`, { stdio: 'inherit' });
  console.log(`Tag v${nextVersion} pushed. GitHub Actions release workflow triggered.`);
} else {
  console.log(`Run "npm run publish -- ${nextVersion} --push" to commit, tag v${nextVersion}, and trigger GitHub Actions installers.`);
}
