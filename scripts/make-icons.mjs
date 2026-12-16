#!/usr/bin/env node
/**
 * Generate cross-platform desktop icons (macOS .icns, Windows .ico + Store logos,
 * Linux PNGs) AND transparent 3D UI wordmark from `src/icon.png`.
 *
 * Usage:
 *   npm run make:icons
 */

import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SOURCE_ICON = path.join(ROOT, 'src', 'icon.png');
const ASSETS_DIR = path.join(ROOT, 'src', 'assets');
const WORDMARK_OUT = path.join(ASSETS_DIR, 'lumina-logo-3d.png');
const SQUARE_ICON_OUT = path.join(ASSETS_DIR, 'lumina-icon-square.png');

if (!fs.existsSync(SOURCE_ICON)) {
  console.error(`[make:icons] Source icon not found: ${SOURCE_ICON}`);
  process.exit(1);
}

fs.mkdirSync(ASSETS_DIR, { recursive: true });

// Step 1: Convert `src/icon.png` (supports WebP/PNG/JPG) into:
//   (a) `src/assets/lumina-logo-3d.png` — tightly cropped transparent RGBA 3D wordmark
//   (b) `src/assets/lumina-icon-square.png` — crisp 1024x1024 rounded-tile app icon for OS bundles
const pyScript = `
import sys
from PIL import Image, ImageDraw, ImageFilter

src_path, wordmark_out, square_out = sys.argv[1], sys.argv[2], sys.argv[3]
im = Image.open(src_path).convert("RGBA")
w, h = im.size
px = im.load()

# Smoothly key out near-black background while preserving full RGB luminance & soft anti-aliased edges
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        lum = max(r, g, b)
        if lum <= 14:
            px[x, y] = (0, 0, 0, 0)
        elif lum < 44:
            # Smooth feather for dark glass shadows/edges
            alpha = int(((lum - 14) / 30.0) * 255)
            # Boost RGB slightly to avoid dark fringing on light backgrounds
            scale = 255.0 / max(alpha, 1)
            px[x, y] = (
                min(255, int(r * min(scale, 1.35))),
                min(255, int(g * min(scale, 1.35))),
                min(255, int(b * min(scale, 1.35))),
                alpha,
            )

# Tightly crop transparent margins (ignoring faint < 25 alpha dust) with small breathing pad
alpha_mask = im.split()[3].point(lambda p: 255 if p > 25 else 0)
bbox = alpha_mask.getbbox()
if bbox:
    pad = 8
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(w, bbox[2] + pad)
    y1 = min(h, bbox[3] + pad)
    cropped = im.crop((x0, y0, x1, y1))
else:
    cropped = im

# Save a crisp, lightweight UI-ready wordmark (max 900px wide for fast rendering)
ui_logo = cropped.copy()
if ui_logo.width > 900:
    ratio = 900.0 / ui_logo.width
    ui_logo = ui_logo.resize((900, max(1, int(ui_logo.height * ratio))), Image.Resampling.LANCZOS)
ui_logo.save(wordmark_out, format="PNG", optimize=True)

# Build 1024x1024 macOS/Windows/Linux app icon tile with subtle dark glass backdrop + 3D shadow
SIZE = 1024
canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

# Rounded squircle dark obsidian background
mask = Image.new("L", (SIZE, SIZE), 0)
draw_mask = ImageDraw.Draw(mask)
margin = 44
radius = 220
draw_mask.rounded_rectangle([margin, margin, SIZE - margin, SIZE - margin], radius=radius, fill=255)

bg = Image.new("RGBA", (SIZE, SIZE), (10, 12, 20, 255))
bg_draw = ImageDraw.Draw(bg)
# Subtle top-left cyan / bottom-right violet ambient glow
glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse([120, 80, 760, 720], fill=(56, 189, 248, 42))
gd.ellipse([300, 320, 920, 940], fill=(168, 85, 247, 40))
glow = glow.filter(ImageFilter.GaussianBlur(120))
bg = Image.alpha_composite(bg, glow)

# Crisp inner glass rim border
rim = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
rim_draw = ImageDraw.Draw(rim)
rim_draw.rounded_rectangle(
    [margin + 3, margin + 3, SIZE - margin - 3, SIZE - margin - 3],
    radius=radius - 2,
    outline=(148, 197, 255, 72),
    width=4,
)
bg = Image.alpha_composite(bg, rim)
canvas.paste(bg, (0, 0), mask)

# Scale cropped 3D wordmark to fit cleanly inside the 1024x1024 icon
target_w = int(SIZE * 0.80)
cw, ch = cropped.size
scale = target_w / max(cw, 1)
new_w = max(1, int(cw * scale))
new_h = max(1, int(ch * scale))
logo_resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)

# Add soft 3D drop shadow behind the wordmark
shadow_alpha = logo_resized.split()[3]
shadow = Image.new("RGBA", (new_w, new_h), (0, 0, 0, 185))
shadow.putalpha(shadow_alpha)
shadow_layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
ox = (SIZE - new_w) // 2
oy = (SIZE - new_h) // 2
shadow_layer.paste(shadow, (ox, oy + 18), shadow)
shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(18))

canvas = Image.alpha_composite(canvas, shadow_layer)
fg_layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
fg_layer.paste(logo_resized, (ox, oy), logo_resized)
canvas = Image.alpha_composite(canvas, fg_layer)

canvas.save(square_out, format="PNG", optimize=True)
print(f"[make:icons] Wrote transparent 3D wordmark ({cropped.size[0]}x{cropped.size[1]}): {wordmark_out}")
print(f"[make:icons] Wrote 1024x1024 OS app icon: {square_out}")
`;

console.log('[make:icons] Preparing transparent 3D wordmark and 1024x1024 OS icon...');
const pyCmd = process.platform === 'win32' ? 'python' : 'python3';
execFileSync(pyCmd, ['-c', pyScript, SOURCE_ICON, WORDMARK_OUT, SQUARE_ICON_OUT], {
  cwd: ROOT,
  stdio: 'inherit',
});

// Step 2: Run Tauri CLI icon generator for macOS (.icns), Windows (.ico + Store logos), and Linux (.png)
console.log('[make:icons] Generating macOS (.icns), Windows (.ico), and Linux (.png) icons via Tauri CLI...');
execSync(`npx tauri icon "${SQUARE_ICON_OUT}"`, {
  cwd: ROOT,
  stdio: 'inherit',
});

console.log('[make:icons] All OS icons generated in src-tauri/icons/!');
