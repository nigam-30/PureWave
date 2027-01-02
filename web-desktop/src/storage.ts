import type { Track } from './backends/types';

export interface Playlist {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  tracks: Track[];
}

const KEYS = {
  playlists: 'purewave_playlists_v1',
  liked: 'purewave_liked_v1',
  recent: 'purewave_recent_v1',
  stats: 'purewave_stats_v1',
  autoplay: 'purewave_autoplay_v1',
};

export interface ListeningStats {
  songPlays: Record<string, number>;
  artistPlays: Record<string, number>;
}

export function loadListeningStats(): ListeningStats {
  return readJson<ListeningStats>(KEYS.stats, { songPlays: {}, artistPlays: {} });
}

export function saveListeningStats(stats: ListeningStats): void {
  writeJson(KEYS.stats, stats);
}

export function recordTrackPlay(stats: ListeningStats, track: Track): ListeningStats {
  const primaryArtist = (track.artist.split(',')[0] || '').trim().toLowerCase();
  const nextSongPlays = {
    ...stats.songPlays,
    [track.id]: (stats.songPlays[track.id] ?? 0) + 1,
  };
  const nextArtistPlays = primaryArtist
    ? { ...stats.artistPlays, [primaryArtist]: (stats.artistPlays[primaryArtist] ?? 0) + 1 }
    : stats.artistPlays;
  return { songPlays: nextSongPlays, artistPlays: nextArtistPlays };
}

export function pickRecommendationSeed(
  stats: ListeningStats,
  recent: Track[],
  liked: Track[],
): Track | null {
  const candidates: Track[] = [];
  const seen = new Set<string>();
  for (const t of [...recent.slice(0, 12), ...liked.slice(0, 12)]) {
    if (t.source === 'local' || seen.has(t.id)) continue;
    seen.add(t.id);
    candidates.push(t);
  }
  if (candidates.length === 0) return null;

  let best = candidates[0];
  let bestScore = -1;
  candidates.forEach((t, idx) => {
    const artistKey = (t.artist.split(',')[0] || '').trim().toLowerCase();
    const songCount = stats.songPlays[t.id] ?? 0;
    const artistCount = stats.artistPlays[artistKey] ?? 0;
    const isLiked = liked.some((l) => l.id === t.id) ? 2 : 0;
    const recencyBonus = Math.max(0, 6 - idx) * 0.4;
    const score = songCount * 2 + artistCount * 0.8 + isLiked + recencyBonus;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  });
  return best;
}

export function loadAutoplay(): boolean {
  return readJson<boolean>(KEYS.autoplay, true);
}

export function saveAutoplay(enabled: boolean): void {
  writeJson(KEYS.autoplay, enabled);
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadPlaylists(): Playlist[] {
  return readJson<Playlist[]>(KEYS.playlists, [
    {
      id: 'pl-late-night',
      name: 'Late Night Vibes',
      description: 'Your personal chill & late-night collection',
      createdAt: Date.now(),
      tracks: [],
    },
  ]);
}

export function savePlaylists(playlists: Playlist[]): boolean {
  return writeJson(KEYS.playlists, playlists);
}

export function loadLiked(): Track[] {
  return readJson<Track[]>(KEYS.liked, []);
}

export function saveLiked(tracks: Track[]): boolean {
  return writeJson(KEYS.liked, tracks);
}

export function loadRecent(): Track[] {
  return readJson<Track[]>(KEYS.recent, []);
}

export function saveRecent(tracks: Track[]): void {
  writeJson(KEYS.recent, tracks.slice(0, 20));
}

export function stripTransientUrl(track: Track): Track {
  // Don't persist ephemeral blob: URLs from local file picker
  if (track.source === 'local') {
    const { streamUrl: _drop, ...rest } = track;
    return rest;
  }
  return track;
}

const VALID_SOURCES = new Set(['ytmusic', 'monochrome', 'jiosaavn', 'local']);

function sanitizeTrack(raw: unknown): Track | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.title !== 'string' || typeof obj.artist !== 'string') {
    return null;
  }
  if (typeof obj.source !== 'string' || !VALID_SOURCES.has(obj.source)) return null;
  if (obj.artworkUrl !== undefined && (typeof obj.artworkUrl !== 'string' || !/^https:\/\//i.test(obj.artworkUrl))) {
    delete obj.artworkUrl;
  }
  return stripTransientUrl(obj as unknown as Track);
}

export function parsePlaylistsBackup(rawJson: string): { liked: Track[]; playlists: Playlist[] } | null {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') return null;
    const root = parsed as Record<string, unknown>;
    const liked = Array.isArray(root.liked)
      ? root.liked.map(sanitizeTrack).filter((t): t is Track => Boolean(t))
      : [];
    const playlists: Playlist[] = Array.isArray(root.playlists)
      ? root.playlists
          .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object')
          .map((p, idx) => ({
            id: typeof p.id === 'string' && p.id.trim() ? p.id : `pl-import-${Date.now()}-${idx}`,
            name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'Imported Playlist',
            description: typeof p.description === 'string' ? p.description : 'Imported PureWave playlist',
            createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
            tracks: Array.isArray(p.tracks)
              ? p.tracks.map(sanitizeTrack).filter((t): t is Track => Boolean(t))
              : [],
          }))
      : [];
    if (liked.length === 0 && playlists.length === 0) return null;
    return { liked, playlists };
  } catch {
    return null;
  }
}
