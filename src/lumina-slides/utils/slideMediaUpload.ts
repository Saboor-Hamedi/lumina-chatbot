/**
 * Lightweight local media uploader for Slide Studio videos, GIFs, and images.
 * Uploads raw binary directly to the local loopback server so videos stream via
 * HTTP 206 Partial Content (fast seek/scrubbing) and persist across reloads.
 */
import { API_BASE } from '../../lib/apiClient';

export async function uploadSlideMediaFile(file: File): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE}/api/slides/media/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name || 'media.mp4'),
      },
      body: file,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: string };
    if (!data?.url) return null;
    return data.url.startsWith('http') ? data.url : `${API_BASE}${data.url}`;
  } catch {
    return null;
  }
}
