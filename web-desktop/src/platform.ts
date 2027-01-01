import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isNativeIos = (): boolean => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

const MOBILE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

export type ApiTarget = 'ytmusic' | 'monochrome' | 'jiosaavn' | 'lrclib';

/**
 * Returns extra request headers needed only inside Capacitor native builds
 * (where WKWebView/URLSession bypasses Vite's dev proxy and Electron's webRequest hooks).
 */
export function nativeHeadersFor(target: ApiTarget, extra?: Record<string, string>): Record<string, string> {
  const merged: Record<string, string> = { ...(extra ?? {}) };
  if (!isNativeApp()) return merged;

  switch (target) {
    case 'ytmusic':
      merged['User-Agent'] = MOBILE_SAFARI_UA;
      merged['Origin'] = 'https://music.youtube.com';
      merged['Referer'] = 'https://music.youtube.com/';
      break;
    case 'jiosaavn':
      merged['User-Agent'] = MOBILE_SAFARI_UA;
      merged['Cookie'] = 'explicit_content=1';
      break;
    case 'monochrome':
      merged['User-Agent'] = 'PureWave/1.0';
      break;
    case 'lrclib':
      merged['User-Agent'] = 'PureWave/1.0 (https://github.com/nigam-30/PureWave)';
      break;
  }
  return merged;
}

export interface ApiResponse {
  ok: boolean;
  status: number;
  headers: Record<string, string>;
  json<T = unknown>(): Promise<T>;
  getHeader(name: string): string | null;
}

function normalizeHeaders(raw: Headers | Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (raw instanceof Headers) {
    raw.forEach((v, k) => {
      out[k.toLowerCase()] = v;
    });
    return out;
  }
  for (const [k, v] of Object.entries(raw || {})) {
    out[k.toLowerCase()] = String(v);
  }
  return out;
}

/**
 * Sends HTTP requests using native CapacitorHttp inside iOS (no CORS blocks, custom headers supported)
 * and standard fetch() in Web / Electron.
 */
export async function apiRequest(
  target: ApiTarget,
  url: string,
  options: { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: unknown } = {},
): Promise<ApiResponse> {
  const method = options.method ?? 'GET';
  const headers = nativeHeadersFor(target, options.headers);

  if (isNativeApp()) {
    const res = await CapacitorHttp.request({
      url,
      method,
      headers,
      ...(options.body !== undefined ? { data: options.body } : {}),
      responseType: 'json',
    });
    const normalized = normalizeHeaders(res.headers as Record<string, string>);
    const parsedData =
      typeof res.data === 'string'
        ? (() => {
            try {
              return JSON.parse(res.data);
            } catch {
              return res.data;
            }
          })()
        : res.data;

    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      headers: normalized,
      async json<T = unknown>() {
        return parsedData as T;
      },
      getHeader(name: string) {
        return normalized[name.toLowerCase()] ?? null;
      },
    };
  }

  const res = await fetch(url, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const normalized = normalizeHeaders(res.headers);
  return {
    ok: res.ok,
    status: res.status,
    headers: normalized,
    json: <T = unknown>() => res.json() as Promise<T>,
    getHeader: (name: string) => res.headers.get(name) ?? normalized[name.toLowerCase()] ?? null,
  };
}

/**
 * Sends a generic GET/POST request for text responses (used by playlist importer for Spotify, Apple Music,
 * Tidal, Deezer, and short links). Uses CapacitorHttp on native iOS and fetch() on Web/Electron.
 */
export async function externalFetchText(
  url: string,
  options: { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string; signal?: AbortSignal } = {},
): Promise<{ ok: boolean; status: number; url: string; text: string; headers: Record<string, string> }> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { ...(options.headers ?? {}) };

  if (isNativeApp()) {
    headers['User-Agent'] = MOBILE_SAFARI_UA;
    headers['Accept-Language'] = 'en-US,en;q=0.9';
    const res = await CapacitorHttp.request({
      url,
      method,
      headers,
      ...(options.body !== undefined ? { data: options.body } : {}),
      responseType: 'text',
    });
    const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      url: res.url || url,
      text,
      headers: normalizeHeaders(res.headers as Record<string, string>),
    };
  }

  const res = await fetch(url, {
    method,
    headers,
    body: options.body,
    signal: options.signal,
  });
  const text = await res.text();
  return {
    ok: res.ok,
    status: res.status,
    url: res.url || url,
    text,
    headers: normalizeHeaders(res.headers),
  };
}

/** Opens an external https:// URL in Safari (iOS) or a new tab (Web/Electron). */
export async function openExternalUrl(url: string): Promise<void> {
  if (!/^https:\/\//i.test(url)) return;
  if (isNativeApp()) {
    await Browser.open({ url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** Exports JSON backup using native Share sheet on iOS, or file download on Web/Electron. */
export async function exportJsonBackup(filename: string, jsonText: string): Promise<void> {
  if (isNativeApp()) {
    const saved = await Filesystem.writeFile({
      path: filename,
      data: jsonText,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: 'PureWave Playlists Backup',
      text: 'PureWave playlists & liked songs JSON backup',
      url: saved.uri,
      dialogTitle: 'Save or share PureWave backup',
    });
    return;
  }

  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
