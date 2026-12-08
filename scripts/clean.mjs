#!/usr/bin/env node
/** Cross-platform `npm run clean`: removes build outputs and the sidecar copies. */
import fs from 'fs';

for (const target of ['dist', 'server.js', 'src-tauri/resources', 'src-tauri/binaries']) {
  fs.rmSync(target, { recursive: true, force: true });
  console.log(`removed ${target}`);
}
