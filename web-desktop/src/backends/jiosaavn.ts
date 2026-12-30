import CryptoJS from 'crypto-js';
import { apiRequest } from '../platform';
import type { Track } from './types';

// Standard JioSaavn client endpoint & fixed DES key (same protocol as modules/jiosaavn/JioSaavnModule.kt)
// During local Vite web dev, route through /proxy/jiosaavn to avoid browser CORS blocks.
const SAAVN_API = import.meta.env.DEV ? '/proxy/jiosaavn/api.php' : 'https://www.jiosaavn.com/api.php';
const MEDIA_KEY = '38346591';

function unescapeHtml(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

export function decryptJioSaavnUrl(encrypted: string, preferredKbps: 320 | 160 | 96 = 320): string | null {
  try {
    const key = CryptoJS.enc.Utf8.parse(MEDIA_KEY);
    const decrypted = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(encrypted.trim()) } as CryptoJS.lib.CipherParams,
      key,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 },
    ).toString(CryptoJS.enc.Utf8);

    const upgraded = decrypted.replace(/^http:\/\//i, 'https://');
    if (!upgraded.startsWith('https://')) return null;
    return upgraded.replace(/_(12|48|96|160|320)\.(mp4|m4a|aac|mp3)(?=[?#]|$)/i, `_${preferredKbps}.$2`);
  } catch {
    return null;
  }
}

export async function searchJioSaavn(query: string, limit = 15): Promise<Track[]> {
  const url = `${SAAVN_API}?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=android&p=1&n=${limit}&q=${encodeURIComponent(query.trim())}`;
  const res = await apiRequest('jiosaavn', url, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`JioSaavn returned HTTP ${res.status}`);
  }
  const root = (await res.json()) as { results?: Array<Record<string, unknown>> };
  const results = Array.isArray(root?.results) ? root.results : [];

  return results.flatMap((song) => {
    const more = song.more_info as Record<string, unknown> | undefined;
    const encrypted = typeof more?.encrypted_media_url === 'string' ? more.encrypted_media_url : '';
    const id = song.id != null ? String(song.id) : '';
    const rawTitle = typeof song.title === 'string' ? song.title : '';
    if (!id || !rawTitle || !encrypted) return [];

    const artistMap = more?.artistMap as { primary_artists?: Array<{ name?: string }> } | undefined;
    const artists = (artistMap?.primary_artists ?? [])
      .map((a) => (a.name ? unescapeHtml(a.name) : ''))
      .filter(Boolean)
      .join(', ');

    const has320 = String(more?.['320kbps']).toLowerCase() === 'true';
    const rawImage = typeof song.image === 'string' ? song.image : undefined;
    const artworkUrl = rawImage?.replace(/150x150/g, '500x500');
    const durationSec = more?.duration ? Number(more.duration) : undefined;

    return [
      {
        id: `saavn:${id}`,
        source: 'jiosaavn' as const,
        title: unescapeHtml(rawTitle),
        artist: artists || 'Unknown Artist',
        album: typeof more?.album === 'string' ? unescapeHtml(more.album) : undefined,
        durationSec: Number.isFinite(durationSec) ? durationSec : undefined,
        artworkUrl,
        qualityLabel: has320 ? 'AAC 320' : 'AAC 160',
        encryptedUrl: encrypted,
        has320,
      },
    ];
  });
}

export function resolveJioSaavnStream(track: Track, preferredKbps: 320 | 160 | 96 = 320): string {
  if (!track.encryptedUrl) throw new Error('Missing JioSaavn encrypted media URL.');
  const target = preferredKbps === 320 && !track.has320 ? 160 : preferredKbps;
  const decrypted = decryptJioSaavnUrl(track.encryptedUrl, target);
  if (!decrypted) throw new Error('Could not decrypt JioSaavn stream URL.');
  return decrypted;
}
