/**
 * Cross-Platform Native Save-File Helper
 * Lets users pick their favorite folder & filename using the native OS dialog
 * (Windows SaveFileDialog, macOS osascript, Linux zenity/kdialog) via /api/system/save-file,
 * falling back to a browser blob download only if the desktop endpoint is unavailable.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { apiJson } from '../../lib/apiClient';

export interface SaveFileResult {
  saved: boolean;
  canceled: boolean;
  path?: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function triggerBrowserBlobDownload(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string
): void {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Keep URL alive long enough for WebView2 (Windows), WKWebView (macOS), and WebKitGTK (Linux)
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export interface SaveFileFilterOption {
  label: string;
  extension: string;
}

const DEFAULT_PRESENTATION_FILTERS: SaveFileFilterOption[] = [
  { label: 'PowerPoint Presentation', extension: 'pptx' },
  { label: 'PDF Document', extension: 'pdf' },
  { label: 'WebM HD Video', extension: 'webm' },
  { label: 'Word Document', extension: 'docx' },
  { label: 'Excel Workbook', extension: 'xlsx' },
];

export async function saveExportBytesWithPicker(params: {
  bytes: Uint8Array;
  defaultFileName: string;
  mimeType: string;
  extension: 'pptx' | 'pdf' | 'webm' | 'mp4';
  filterLabel: string;
  extraFilters?: SaveFileFilterOption[];
}): Promise<SaveFileResult> {
  try {
    const resp = await apiJson<{ saved: boolean; canceled?: boolean; path?: string }>(
      '/api/system/save-file',
      {
        method: 'POST',
        body: JSON.stringify({
          defaultFileName: params.defaultFileName,
          extension: params.extension,
          filterLabel: params.filterLabel,
          extraFilters: params.extraFilters ?? DEFAULT_PRESENTATION_FILTERS,
          contentBase64: uint8ToBase64(params.bytes),
        }),
      }
    );
    if (resp?.canceled) {
      return { saved: false, canceled: true };
    }
    if (resp?.saved) {
      return { saved: true, canceled: false, path: resp.path };
    }
  } catch {
    // Endpoint unavailable — fall back cleanly to browser download below.
  }
  triggerBrowserBlobDownload(params.bytes, params.defaultFileName, params.mimeType);
  return { saved: true, canceled: false };
}
