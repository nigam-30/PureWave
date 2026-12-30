import { apiRequest } from '../platform';
import type { MonochromeKind, MonochromeServer, Track } from './types';

export const DEFAULT_MONOCHROME_SERVER: MonochromeServer = {
  url: 'https://conductor.monochrome.st',
  name: 'conductor.monochrome.st',
  kind: 'conductor',
  builtIn: true,
};

const STORAGE_KEY = 'purewave_monochrome_servers';
const VALID_KINDS = new Set<MonochromeKind>(['conductor', 'streamer', 'relay']);

export function isAllowedServerUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

export function loadMonochromeServers(): MonochromeServer[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const custom: MonochromeServer[] = Array.isArray(parsed)
      ? parsed.filter(
          (entry): entry is MonochromeServer =>
            Boolean(entry) &&
            typeof entry === 'object' &&
            typeof (entry as MonochromeServer).url === 'string' &&
            typeof (entry as MonochromeServer).name === 'string' &&
            VALID_KINDS.has((entry as MonochromeServer).kind) &&
            isAllowedServerUrl((entry as MonochromeServer).url),
        )
      : [];
    return [...custom, DEFAULT_MONOCHROME_SERVER];
  } catch {
    return [DEFAULT_MONOCHROME_SERVER];
  }
}

export function saveCustomMonochromeServers(servers: MonochromeServer[]): void {
  const custom = servers.filter((s) => !s.builtIn);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(custom));
}

function baseFor(server: MonochromeServer): string {
  // During local Vite web dev, proxy the built-in Monochrome host to avoid browser CORS blocks.
  if (import.meta.env.DEV && server.url === DEFAULT_MONOCHROME_SERVER.url) {
    return '/proxy/monochrome';
  }
  return server.url.replace(/\/+$/, '');
}

// Exact paths from modules/monochrome/src/main/kotlin/.../MonochromeModule.kt (lines 400-404)
function searchUrl(server: MonochromeServer, query: string, limit = 15): string {
  const q = encodeURIComponent(query.trim());
  const base = baseFor(server);
  switch (server.kind) {
    case 'conductor':
      return `${base}/catalog/search/tracks?q=${q}&limit=${limit}`;
    case 'streamer':
      return `${base}/search/tracks?q=${q}&limit=${limit}`;
    case 'relay':
      return `${base}/search?q=${q}&n=${limit}`;
  }
}

function headersFor(kind: MonochromeKind): Record<string, string> {
  const base: Record<string, string> = { Accept: 'application/json' };
  if (kind === 'relay') base['X-Relay-Client'] = 'relay/2';
  return base;
}

function pickArt(obj: Record<string, unknown>): string | undefined {
  const direct = obj.cover || obj.artwork || obj.image || obj.thumbnail;
  if (typeof direct === 'string' && isAllowedServerUrl(direct)) return direct;
  const album = obj.album as Record<string, unknown> | undefined;
  if (album && typeof album.cover === 'string') {
    if (isAllowedServerUrl(album.cover)) return album.cover;
    return `https://resources.tidal.com/images/${album.cover.replace(/-/g, '/')}/320x320.jpg`;
  }
  return undefined;
}

function parseTracks(server: MonochromeServer, data: unknown): Track[] {
  const root = data as Record<string, unknown> | null;
  if (!root) return [];
  const rawList = (server.kind === 'relay' ? root.data : root.tracks) as unknown[];
  if (!Array.isArray(rawList)) return [];

  return rawList.flatMap((entry) => {
    const item = entry as Record<string, unknown>;
    const id = item.id != null ? String(item.id) : '';
    const title = typeof item.title === 'string' ? item.title : '';
    if (!id || !title) return [];

    let artist = '';
    if (typeof item.artist === 'string') {
      artist = item.artist;
    } else if (item.artist && typeof item.artist === 'object') {
      artist = String((item.artist as Record<string, unknown>).name ?? '');
    } else if (Array.isArray(item.artists)) {
      artist = item.artists
        .map((a) => (typeof a === 'string' ? a : String((a as Record<string, unknown>).name ?? '')))
        .filter(Boolean)
        .join(', ');
    }

    const albumObj = item.album as Record<string, unknown> | string | undefined;
    const album = typeof albumObj === 'string' ? albumObj : (albumObj?.title as string | undefined);
    const durationSec = typeof item.duration === 'number' ? item.duration : undefined;

    return [
      {
        id: `mono:${id}`,
        source: 'monochrome' as const,
        title,
        artist: artist || 'Unknown Artist',
        album,
        durationSec,
        artworkUrl: pickArt(item),
        qualityLabel: 'FLAC',
        serverUrl: server.url,
        serverKind: server.kind,
      },
    ];
  });
}

export async function searchMonochrome(query: string, servers: MonochromeServer[]): Promise<Track[]> {
  let lastError: unknown;
  for (const server of servers) {
    try {
      const res = await apiRequest('monochrome', searchUrl(server, query), {
        headers: headersFor(server.kind),
      });
      if (res.status === 401) {
        lastError = new Error(
          `${server.name} requires a quick browser check (401). Try adding a custom server in Settings or use JioSaavn below.`,
        );
        continue;
      }
      if (!res.ok) {
        lastError = new Error(`${server.name} returned HTTP ${res.status}`);
        continue;
      }
      const json = await res.json();
      return parseTracks(server, json);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Monochrome unreachable.');
}

// Exact stream endpoints from MonochromeModule.kt (lines 294-398)
export async function resolveMonochromeStream(track: Track): Promise<string> {
  const rawId = track.id.replace(/^mono:/, '');
  const server: MonochromeServer = {
    url: track.serverUrl || DEFAULT_MONOCHROME_SERVER.url,
    name: track.serverUrl || DEFAULT_MONOCHROME_SERVER.name,
    kind: track.serverKind || 'conductor',
  };
  const base = baseFor(server);

  if (server.kind === 'conductor') {
    const res = await apiRequest('monochrome', `${base}/v2/play/${encodeURIComponent(rawId)}?q=lossless`, {
      headers: headersFor('conductor'),
    });
    if (res.status === 401) {
      throw new Error('Monochrome requires a session check (401). Add a custom server or play via JioSaavn.');
    }
    if (!res.ok) throw new Error(`Monochrome stream returned HTTP ${res.status}`);
    const data = (await res.json()) as Record<string, unknown>;
    if (typeof data.url === 'string' && data.url.length > 0) {
      const candidate = data.url.startsWith('http')
        ? data.url
        : `${server.url.replace(/\/+$/, '')}${data.url.startsWith('/') ? '' : '/'}${data.url}`;
      if (!isAllowedServerUrl(candidate)) {
        throw new Error('Blocked unsafe stream URL returned by Monochrome.');
      }
      return candidate;
    }
    throw new Error('No FLAC stream URL returned by Monochrome.');
  }

  if (server.kind === 'relay') {
    const res = await apiRequest('monochrome', `${base}/s/${encodeURIComponent(rawId)}?q=flac`, {
      headers: headersFor('relay'),
    });
    const link = res.getHeader('X-Relay-Stream');
    if (link && isAllowedServerUrl(link)) return link;
    throw new Error('Relay server did not return a playable stream URL.');
  }

  return `${base}/track/${encodeURIComponent(rawId)}`;
}
