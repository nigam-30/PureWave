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
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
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

export function savePlaylists(playlists: Playlist[]): void {
  writeJson(KEYS.playlists, playlists);
}

export function loadLiked(): Track[] {
  return readJson<Track[]>(KEYS.liked, []);
}

export function saveLiked(tracks: Track[]): void {
  writeJson(KEYS.liked, tracks);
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
