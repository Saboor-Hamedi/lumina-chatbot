/**
 * Native OS Save-File Dialog Service
 * Opens a razor-sharp, Per-Monitor V2 HiDPI native Save dialog on Windows
 * (EnableVisualStyles + SetProcessDpiAwarenessContext(-4), eliminating blurry bitmap scaling),
 * plus native macOS (osascript) and Linux (zenity/kdialog) dialogs.
 * Supports Microsoft-style "Save as type:" format dropdown filtering.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { getSystemDocumentsDir } from './drawVaultService.ts';

export interface SaveFileFilterOption {
  label: string;
  extension: string;
}

export interface NativeSaveFileParams {
  defaultFileName: string;
  extension: string;
  filterLabel: string;
  extraFilters?: SaveFileFilterOption[];
  bytes: Buffer;
}

export interface NativeSaveFileResult {
  saved: boolean;
  canceled: boolean;
  path?: string;
  extension?: string;
}

function sanitizeDefaultName(name: string, ext: string): string {
  const cleanExt = ext.replace(/^\./, '').toLowerCase() || 'bin';
  const base = String(name || 'Lumina_Export')
    .replace(/[—–―]/g, '-')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const withExt = base.toLowerCase().endsWith(`.${cleanExt}`) ? base : `${base}.${cleanExt}`;
  return withExt || `Lumina_Export.${cleanExt}`;
}

function buildWindowsFilterString(
  primaryLabel: string,
  primaryExt: string,
  extraFilters?: SaveFileFilterOption[]
): string {
  const cleanPrimary = primaryExt.replace(/^\./, '').toLowerCase();
  const seen = new Set<string>([cleanPrimary]);
  const parts: string[] = [`${primaryLabel} (*.${cleanPrimary})|*.${cleanPrimary}`];
  for (const f of extraFilters ?? []) {
    const ext = f.extension.replace(/^\./, '').toLowerCase();
    if (!ext || seen.has(ext)) continue;
    seen.add(ext);
    parts.push(`${f.label} (*.${ext})|*.${ext}`);
  }
  parts.push('All files (*.*)|*.*');
  return parts.join('|').replace(/'/g, "''");
}

export function pickSaveFilePath(
  defaultFileName: string,
  extension: string,
  filterLabel: string,
  extraFilters?: SaveFileFilterOption[]
): { path: string | null; canceled: boolean } {
  const safeName = sanitizeDefaultName(defaultFileName, extension);
  const cleanExt = extension.replace(/^\./, '').toLowerCase();
  const startDir = getSystemDocumentsDir();

  if (process.platform === 'win32') {
    const escapedDir = startDir.replace(/'/g, "''");
    const escapedName = safeName.replace(/'/g, "''");
    const filterStr = buildWindowsFilterString(filterLabel, cleanExt, extraFilters);

    // Enable Per-Monitor V2 DPI Awareness & Modern Visual Styles so Windows renders
    // a razor-sharp native Office/Explorer SaveFileDialog (never blurry bitmap scaling).
    const psScript = [
      'Add-Type -TypeDefinition @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public static class LuminaDpi {',
      '  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);',
      '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
      '  public static void EnableCrisp() {',
      '    try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); }',
      '    catch { try { SetProcessDPIAware(); } catch {} }',
      '  }',
      '}',
      '"@ -ErrorAction SilentlyContinue',
      'try { [LuminaDpi]::EnableCrisp() } catch {}',
      'Add-Type -AssemblyName System.Windows.Forms',
      'Add-Type -AssemblyName System.Drawing',
      '[System.Windows.Forms.Application]::EnableVisualStyles()',
      '$dialog = New-Object System.Windows.Forms.SaveFileDialog',
      `$dialog.Title = 'Save As'`,
      `$dialog.Filter = '${filterStr}'`,
      '$dialog.FilterIndex = 1',
      `$dialog.DefaultExt = '${cleanExt}'`,
      '$dialog.AddExtension = $true',
      '$dialog.AutoUpgradeEnabled = $true',
      `$dialog.FileName = '${escapedName}'`,
      `if (Test-Path -LiteralPath '${escapedDir}') { $dialog.InitialDirectory = '${escapedDir}' }`,
      '$dialog.OverwritePrompt = $true',
      '$dialog.RestoreDirectory = $true',
      '$owner = New-Object System.Windows.Forms.Form',
      '$owner.TopMost = $true',
      '$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen',
      '$owner.Size = New-Object System.Drawing.Size(0, 0)',
      '$owner.ShowInTaskbar = $false',
      '$owner.Opacity = 0',
      '$owner.Show()',
      '$owner.Activate()',
      '$result = $dialog.ShowDialog($owner)',
      '$owner.Close()',
      '$owner.Dispose()',
      'if ($result -eq [System.Windows.Forms.DialogResult]::OK -and $dialog.FileName) { [Console]::Out.Write($dialog.FileName) }',
    ].join('\n');

    const selected = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-STA', '-Command', psScript],
      { encoding: 'utf8', timeout: 120000, windowsHide: true }
    ).trim();
    return selected ? { path: selected, canceled: false } : { path: null, canceled: true };
  }

  if (process.platform === 'darwin') {
    const escapedName = safeName.replace(/"/g, '\\"');
    const escapedDir = startDir.replace(/"/g, '\\"');
    try {
      const selected = execFileSync(
        'osascript',
        [
          '-e',
          `POSIX path of (choose file name with prompt "Save As — ${filterLabel}" default name "${escapedName}" default location POSIX file "${escapedDir}")`,
        ],
        { encoding: 'utf8', timeout: 120000 }
      ).trim();
      return selected ? { path: selected, canceled: false } : { path: null, canceled: true };
    } catch {
      return { path: null, canceled: true };
    }
  }

  // Linux: zenity first, then kdialog
  const defaultFullPath = path.join(startDir, safeName);
  try {
    const filterArgs = [
      `--file-filter=${filterLabel} | *.${cleanExt}`,
      ...(extraFilters ?? []).map((f) => `--file-filter=${f.label} | *.${f.extension.replace(/^\./, '').toLowerCase()}`),
      '--file-filter=All files | *',
    ];
    const selected = execFileSync(
      'zenity',
      ['--file-selection', '--save', '--confirm-overwrite', '--title=Save As', `--filename=${defaultFullPath}`, ...filterArgs],
      { encoding: 'utf8', timeout: 120000 }
    ).trim();
    return selected ? { path: selected, canceled: false } : { path: null, canceled: true };
  } catch {
    try {
      const selected = execFileSync(
        'kdialog',
        ['--getsavefilename', defaultFullPath, `*.${cleanExt}|${filterLabel}`],
        { encoding: 'utf8', timeout: 120000 }
      ).trim();
      return selected ? { path: selected, canceled: false } : { path: null, canceled: true };
    } catch {
      return { path: null, canceled: true };
    }
  }
}

export function saveNativeFileWithDialog(params: NativeSaveFileParams): NativeSaveFileResult {
  const picked = pickSaveFilePath(
    params.defaultFileName,
    params.extension,
    params.filterLabel,
    params.extraFilters
  );
  if (picked.canceled || !picked.path) {
    return { saved: false, canceled: true };
  }
  const cleanExt = params.extension.replace(/^\./, '').toLowerCase();
  const existingExt = path.extname(picked.path).replace(/^\./, '').toLowerCase();
  const targetPath = existingExt ? picked.path : `${picked.path}.${cleanExt}`;
  const finalExt = path.extname(targetPath).replace(/^\./, '').toLowerCase() || cleanExt;

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, params.bytes);
  fs.renameSync(tmpPath, targetPath);
  return { saved: true, canceled: false, path: targetPath, extension: finalExt };
}
