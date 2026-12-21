import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface CodeRunFigure {
  name: string;
  mimeType: 'image/png' | 'image/svg+xml' | 'text/html';
  dataUrl?: string;
  html?: string;
  svg?: string;
}

export interface CodeRunResult {
  ok: boolean;
  runtime: string;
  language: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  figures: CodeRunFigure[];
  hint?: string;
}

export interface CodeRuntimeInfo {
  python: { available: boolean; command: string | null; version: string | null };
  node: { available: boolean; command: string; version: string };
}

const MAX_OUTPUT_CHARS = 200_000;
const DEFAULT_TIMEOUT_MS = 25_000;
const MAX_TIMEOUT_MS = 60_000;
const MAX_FIGURES = 6;
const MAX_FIGURE_BYTES = 6 * 1024 * 1024;

let cachedPythonCmd: { command: string | null; version: string | null } | null = null;

function runQuickProbe(command: string, args: string[], timeoutMs = 4000): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      let out = '';
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve(null);
      }, timeoutMs);
      child.stdout.on('data', (chunk) => {
        out += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk) => {
        out += chunk.toString('utf8');
      });
      child.on('error', () => {
        clearTimeout(timer);
        resolve(null);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve(code === 0 ? out.trim() : null);
      });
    } catch {
      resolve(null);
    }
  });
}

export async function detectCodeRuntimes(forceRefresh = false): Promise<CodeRuntimeInfo> {
  if (!cachedPythonCmd || forceRefresh) {
    const candidates =
      process.platform === 'win32'
        ? [
            { cmd: 'python', args: ['--version'] },
            { cmd: 'py', args: ['-3', '--version'] },
            { cmd: 'python3', args: ['--version'] },
          ]
        : [
            { cmd: 'python3', args: ['--version'] },
            { cmd: 'python', args: ['--version'] },
          ];
    let foundCmd: string | null = null;
    let foundVer: string | null = null;
    for (const c of candidates) {
      const ver = await runQuickProbe(c.cmd, c.args);
      if (ver && /Python\s+3\./i.test(ver)) {
        foundCmd = c.cmd === 'py' ? 'py -3' : c.cmd;
        foundVer = ver.replace(/^Python\s+/i, '').trim();
        break;
      }
    }
    cachedPythonCmd = { command: foundCmd, version: foundVer };
  }

  return {
    python: {
      available: Boolean(cachedPythonCmd.command),
      command: cachedPythonCmd.command,
      version: cachedPythonCmd.version,
    },
    node: {
      available: true,
      command: process.execPath,
      version: process.version.replace(/^v/, ''),
    },
  };
}

function normalizeLanguage(raw: string): 'python' | 'javascript' | 'typescript' | 'unsupported' {
  const lang = raw.trim().toLowerCase();
  if (lang === 'python' || lang === 'py' || lang === 'python3') return 'python';
  if (lang === 'javascript' || lang === 'js' || lang === 'mjs' || lang === 'cjs' || lang === 'node') {
    return 'javascript';
  }
  if (lang === 'typescript' || lang === 'ts' || lang === 'mts') return 'typescript';
  return 'unsupported';
}

function buildPythonWrapper(userCode: string, outputDir: string): string {
  const escapedDir = outputDir.replace(/\\/g, '\\\\');
  return [
    '# -*- coding: utf-8 -*-',
    'import os, sys, atexit',
    `os.environ.setdefault("MPLBACKEND", "Agg")`,
    `__LUMINA_FIG_DIR__ = "${escapedDir}"`,
    '__lumina_fig_counter__ = [0]',
    '__lumina_saved_figs__ = set()',
    'def __lumina_save_mpl_figs__():',
    '    try:',
    '        plt_mod = sys.modules.get("matplotlib.pyplot")',
    '        if plt_mod is None:',
    '            return',
    '        fignums = list(plt_mod.get_fignums())',
    '        for num in fignums:',
    '            fig = plt_mod.figure(num)',
    '            if not fig.axes:',
    '                continue',
    '            __lumina_fig_counter__[0] += 1',
    `            out_path = os.path.join(__LUMINA_FIG_DIR__, f"lumina_fig_{__lumina_fig_counter__[0]}.png")`,
    '            try:',
    '                fig.savefig(out_path, dpi=150, bbox_inches="tight", pad_inches=0.18, facecolor=fig.get_facecolor())',
    '            except Exception:',
    '                fig.savefig(out_path, dpi=150, bbox_inches="tight", pad_inches=0.18)',
    '            __lumina_saved_figs__.add(out_path)',
    '        plt_mod.close("all")',
    '    except Exception:',
    '        pass',
    '',
    'try:',
    '    import matplotlib',
    '    matplotlib.use("Agg", force=True)',
    '    import matplotlib.pyplot as __lumina_plt__',
    '    def __lumina_show__(*args, **kwargs):',
    '        __lumina_save_mpl_figs__()',
    '    __lumina_plt__.show = __lumina_show__',
    'except Exception:',
    '    pass',
    '',
    'try:',
    '    import plotly.io as __lumina_pio__',
    '    __lumina_orig_plotly_show__ = getattr(__lumina_pio__, "show", None)',
    '    def __lumina_plotly_show__(fig, *args, **kwargs):',
    '        try:',
    '            __lumina_fig_counter__[0] += 1',
    '            out_html = os.path.join(__LUMINA_FIG_DIR__, f"lumina_plotly_{__lumina_fig_counter__[0]}.html")',
    '            fig.write_html(out_html, include_plotlyjs="cdn", full_html=True)',
    '        except Exception:',
    '            pass',
    '    __lumina_pio__.show = __lumina_plotly_show__',
    'except Exception:',
    '    pass',
    '',
    'atexit.register(__lumina_save_mpl_figs__)',
    '',
    '# === USER CODE START ===',
    userCode,
    '',
    '# === USER CODE END ===',
    '__lumina_save_mpl_figs__()',
  ].join('\n');
}

function deriveErrorHint(stderr: string, lang: 'python' | 'javascript' | 'typescript'): string | undefined {
  if (!stderr) return undefined;
  if (lang === 'python') {
    const modMatch = stderr.match(/ModuleNotFoundError:\s+No module named ['"]([^'"]+)['"]/i);
    if (modMatch?.[1]) {
      const pkg = modMatch[1].split('.')[0];
      return `Missing Python package "${pkg}". Install it locally with: pip install ${pkg}`;
    }
    if (/SyntaxError/i.test(stderr)) {
      return 'Python syntax error — check indentation, quotes, or brackets.';
    }
  } else {
    const modMatch = stderr.match(/Cannot find (?:module|package) ['"]([^'"]+)['"]/i);
    if (modMatch?.[1]) {
      return `Missing Node module "${modMatch[1]}". Try pure standard JS/TS or install the package.`;
    }
  }
  return undefined;
}

function spawnWithCapture(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  env?: NodeJS.ProcessEnv
): Promise<{ stdout: string; stderr: string; exitCode: number | null; timedOut: boolean }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      resolve({
        stdout: stdout.length > MAX_OUTPUT_CHARS ? `${stdout.slice(0, MAX_OUTPUT_CHARS)}\n…[output truncated]` : stdout,
        stderr: stderr.length > MAX_OUTPUT_CHARS ? `${stderr.slice(0, MAX_OUTPUT_CHARS)}\n…[error truncated]` : stderr,
        exitCode,
        timedOut,
      });
    };

    try {
      const child = spawn(command, args, {
        cwd,
        env: env ?? process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        finish(null);
      }, timeoutMs);

      child.stdout.on('data', (chunk) => {
        if (stdout.length <= MAX_OUTPUT_CHARS) stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk) => {
        if (stderr.length <= MAX_OUTPUT_CHARS) stderr += chunk.toString('utf8');
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        stderr += err.message || 'Failed to spawn process.';
        finish(1);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        finish(code);
      });
    } catch (err) {
      stderr += err instanceof Error ? err.message : 'Unable to start runtime.';
      finish(1);
    }
  });
}

async function collectFigures(figDir: string): Promise<CodeRunFigure[]> {
  const figures: CodeRunFigure[] = [];
  try {
    const entries = (await fs.readdir(figDir)).sort();
    for (const name of entries) {
      if (figures.length >= MAX_FIGURES) break;
      const fullPath = path.join(figDir, name);
      const stat = await fs.stat(fullPath).catch(() => null);
      if (!stat || !stat.isFile() || stat.size === 0 || stat.size > MAX_FIGURE_BYTES) continue;

      if (/\.png$/i.test(name)) {
        const buf = await fs.readFile(fullPath);
        figures.push({
          name,
          mimeType: 'image/png',
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
        });
      } else if (/\.svg$/i.test(name)) {
        const svg = await fs.readFile(fullPath, 'utf8');
        figures.push({
          name,
          mimeType: 'image/svg+xml',
          svg,
        });
      } else if (/^lumina_plotly_.*\.html$/i.test(name)) {
        const html = await fs.readFile(fullPath, 'utf8');
        figures.push({
          name,
          mimeType: 'text/html',
          html,
        });
      }
    }
  } catch {
    // Ignore missing fig dir
  }
  return figures;
}

export async function executeLocalCode(params: {
  language: string;
  code: string;
  timeoutMs?: number;
}): Promise<CodeRunResult> {
  const started = Date.now();
  const lang = normalizeLanguage(params.language);
  const code = String(params.code || '');
  const timeoutMs = Math.min(MAX_TIMEOUT_MS, Math.max(2000, Number(params.timeoutMs) || DEFAULT_TIMEOUT_MS));

  if (!code.trim()) {
    return {
      ok: false,
      runtime: lang,
      language: params.language,
      stdout: '',
      stderr: 'Code snippet is empty.',
      exitCode: 1,
      timedOut: false,
      durationMs: 0,
      figures: [],
    };
  }

  if (lang === 'unsupported') {
    return {
      ok: false,
      runtime: 'none',
      language: params.language,
      stdout: '',
      stderr: `Local runner supports python, javascript, typescript, sql/duckdb, html, and svg (got "${params.language}").`,
      exitCode: 1,
      timedOut: false,
      durationMs: 0,
      figures: [],
    };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lumina-run-'));
  const figDir = path.join(tmpDir, 'figures');
  await fs.mkdir(figDir, { recursive: true });

  try {
    if (lang === 'python') {
      const runtimes = await detectCodeRuntimes();
      if (!runtimes.python.available || !runtimes.python.command) {
        return {
          ok: false,
          runtime: 'python',
          language: params.language,
          stdout: '',
          stderr: 'Python 3 was not found on PATH.',
          exitCode: 127,
          timedOut: false,
          durationMs: Date.now() - started,
          figures: [],
          hint: 'Install Python 3 (or Conda) locally, or ask Lumina for an interactive HTML/SVG/Chart figure that runs offline without Python.',
        };
      }

      const scriptPath = path.join(tmpDir, 'main.py');
      await fs.writeFile(scriptPath, buildPythonWrapper(code, figDir), 'utf8');

      const [cmd, ...prefixArgs] = runtimes.python.command.split(' ');
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        PYTHONUTF8: '1',
        MPLBACKEND: 'Agg',
      };

      const res = await spawnWithCapture(cmd, [...prefixArgs, '-u', scriptPath], tmpDir, timeoutMs, env);
      const figures = await collectFigures(figDir);
      const hint = res.exitCode !== 0 ? deriveErrorHint(res.stderr, 'python') : undefined;

      return {
        ok: !res.timedOut && res.exitCode === 0,
        runtime: `Python ${runtimes.python.version || '3'}`,
        language: params.language,
        stdout: res.stdout,
        stderr: res.timedOut ? `Execution timed out after ${Math.round(timeoutMs / 1000)}s.` : res.stderr,
        exitCode: res.exitCode,
        timedOut: res.timedOut,
        durationMs: Date.now() - started,
        figures,
        hint,
      };
    }

    if (lang === 'javascript') {
      const ext = /\b(import|export)\s/.test(code) ? 'mjs' : 'cjs';
      const scriptPath = path.join(tmpDir, `main.${ext}`);
      await fs.writeFile(scriptPath, code, 'utf8');
      const res = await spawnWithCapture(process.execPath, [scriptPath], tmpDir, timeoutMs);
      const hint = res.exitCode !== 0 ? deriveErrorHint(res.stderr, 'javascript') : undefined;

      return {
        ok: !res.timedOut && res.exitCode === 0,
        runtime: `Node.js ${process.version.replace(/^v/, '')}`,
        language: params.language,
        stdout: res.stdout,
        stderr: res.timedOut ? `Execution timed out after ${Math.round(timeoutMs / 1000)}s.` : res.stderr,
        exitCode: res.exitCode,
        timedOut: res.timedOut,
        durationMs: Date.now() - started,
        figures: [],
        hint,
      };
    }

    // typescript
    const scriptPath = path.join(tmpDir, 'main.ts');
    await fs.writeFile(scriptPath, code, 'utf8');
    const res = await spawnWithCapture(
      process.execPath,
      ['--experimental-strip-types', scriptPath],
      tmpDir,
      timeoutMs
    );
    const hint = res.exitCode !== 0 ? deriveErrorHint(res.stderr, 'typescript') : undefined;

    return {
      ok: !res.timedOut && res.exitCode === 0,
      runtime: `Node.js TS ${process.version.replace(/^v/, '')}`,
      language: params.language,
      stdout: res.stdout,
      stderr: res.timedOut ? `Execution timed out after ${Math.round(timeoutMs / 1000)}s.` : res.stderr,
      exitCode: res.exitCode,
      timedOut: res.timedOut,
      durationMs: Date.now() - started,
      figures: [],
      hint,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
