/**
 * Slide Workspace Media Helpers
 * Preserves animated GIFs and video files untouched (never flattening them to
 * static canvas frames) while compressing large static images into data URLs
 * consistently across Windows, macOS, and Linux.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

export function isVideoMediaUrl(url?: string): boolean {
  if (!url) return false;
  return /^data:video\//i.test(url) || /\.(mp4|webm|mov|ogg|m4v)(\?|#|$)/i.test(url);
}

export function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read media file.'));
    reader.onload = () => {
      const rawUrl = String(reader.result ?? '');
      // Preserve SVG, animated GIF, and video files untouched so animation/playback works.
      if (
        file.type === 'image/svg+xml' ||
        file.type === 'image/gif' ||
        file.type.startsWith('video/')
      ) {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(outType, 0.88));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
