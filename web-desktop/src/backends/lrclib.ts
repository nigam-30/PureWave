import { apiRequest } from '../platform';
import type { LyricsLine, LyricsResult, Track } from './types';

const LRC_LINE_RE = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;

export function parseLrc(lrc: string): LyricsLine[] {
  const lines: LyricsLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const match = LRC_LINE_RE.exec(raw.trim());
    if (!match) continue;
    const min = Number(match[1]);
    const sec = Number(match[2]);
    const frac = match[3] ? Number(match[3].padEnd(3, '0')) / 1000 : 0;
    const text = match[4].trim();
    if (text) {
      lines.push({ timeSec: min * 60 + sec + frac, text });
    }
  }
  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

export async function fetchLyrics(track: Track): Promise<LyricsResult | null> {
  const params = new URLSearchParams({
    track_name: track.title,
    artist_name: track.artist.split(',')[0].trim(),
  });
  if (track.album) params.set('album_name', track.album);
  if (track.durationSec) params.set('duration', String(Math.round(track.durationSec)));

  try {
    const res = await apiRequest('lrclib', `https://lrclib.net/api/get?${params.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as { syncedLyrics?: string; plainLyrics?: string };
      const synced = data.syncedLyrics ? parseLrc(data.syncedLyrics) : [];
      if (synced.length > 0 || data.plainLyrics) {
        return { synced, plain: data.plainLyrics ?? null, source: 'LRCLib' };
      }
    }
  } catch {
    // fallback to search endpoint below
  }

  try {
    const q = encodeURIComponent(`${track.title} ${track.artist.split(',')[0]}`);
    const res = await apiRequest('lrclib', `https://lrclib.net/api/search?q=${q}`);
    if (!res.ok) return null;
    const list = (await res.json()) as Array<{ syncedLyrics?: string; plainLyrics?: string }>;
    const best = list.find((item) => item.syncedLyrics) ?? list.find((item) => item.plainLyrics);
    if (!best) return null;
    return {
      synced: best.syncedLyrics ? parseLrc(best.syncedLyrics) : [],
      plain: best.plainLyrics ?? null,
      source: 'LRCLib',
    };
  } catch {
    return null;
  }
}
