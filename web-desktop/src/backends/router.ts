import { resolveJioSaavnStream, searchJioSaavn } from './jiosaavn';
import { resolveMonochromeStream, searchMonochrome } from './monochrome';
import { fetchYouTubeMusicRadio, searchYouTubeMusic } from './ytmusic';
import type { MonochromeServer, ResolvedStream, SourceSearchOutcome, Track } from './types';

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickBestMatch(target: Track, candidates: Track[]): Track | null {
  if (candidates.length === 0) return null;
  const targetTitle = normalize(target.title);
  const targetArtist = normalize(target.artist.split(',')[0] || '');

  let best: Track | null = null;
  let bestScore = -1;

  for (const c of candidates) {
    const ct = normalize(c.title);
    const ca = normalize(c.artist);
    let score = 0;
    if (ct === targetTitle) score += 6;
    else if (ct.includes(targetTitle) || targetTitle.includes(ct)) score += 3;
    if (targetArtist && (ca.includes(targetArtist) || targetArtist.includes(ca))) score += 3;
    if (target.durationSec && c.durationSec) {
      const diff = Math.abs(target.durationSec - c.durationSec);
      if (diff <= 4) score += 2;
      else if (diff <= 12) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return bestScore > 0 ? best : candidates[0];
}

export async function searchAllSources(
  query: string,
  monochromeServers: MonochromeServer[],
  enabled: { ytmusic: boolean; monochrome: boolean; jiosaavn: boolean },
): Promise<SourceSearchOutcome[]> {
  const tasks: Array<Promise<SourceSearchOutcome>> = [];

  if (enabled.ytmusic) {
    tasks.push(
      searchYouTubeMusic(query)
        .then((tracks) => ({ source: 'ytmusic' as const, tracks }))
        .catch((err: Error) => ({ source: 'ytmusic' as const, tracks: [], error: err.message })),
    );
  }

  if (enabled.monochrome) {
    tasks.push(
      searchMonochrome(query, monochromeServers)
        .then((tracks) => ({ source: 'monochrome' as const, tracks }))
        .catch((err: Error) => ({ source: 'monochrome' as const, tracks: [], error: err.message })),
    );
  }

  if (enabled.jiosaavn) {
    tasks.push(
      searchJioSaavn(query)
        .then((tracks) => ({ source: 'jiosaavn' as const, tracks }))
        .catch((err: Error) => ({ source: 'jiosaavn' as const, tracks: [], error: err.message })),
    );
  }

  return Promise.all(tasks);
}

export async function resolveTrackStream(
  track: Track,
  monochromeServers: MonochromeServer[],
  jioSaavnKbps: 320 | 160 | 96 = 320,
): Promise<ResolvedStream> {
  if (track.source === 'local') {
    if (!track.streamUrl) throw new Error('Local file URL missing.');
    return { url: track.streamUrl, qualityLabel: track.qualityLabel, resolvedFrom: 'local' };
  }

  if (track.source === 'jiosaavn') {
    return {
      url: resolveJioSaavnStream(track, jioSaavnKbps),
      qualityLabel: track.qualityLabel,
      resolvedFrom: 'jiosaavn',
    };
  }

  if (track.source === 'monochrome') {
    return {
      url: await resolveMonochromeStream(track),
      qualityLabel: track.qualityLabel,
      resolvedFrom: 'monochrome',
    };
  }

  // YouTube Music catalog track → resolve best stream: Monochrome (FLAC) first, then JioSaavn (AAC 320)
  const lookupQuery = `${normalize(track.title)} ${track.artist.split(',')[0] ?? ''}`.trim();
  const [monoCandidates, saavnCandidates] = await Promise.all([
    searchMonochrome(lookupQuery, monochromeServers).catch(() => [] as Track[]),
    searchJioSaavn(lookupQuery, 8).catch(() => [] as Track[]),
  ]);

  const monoMatch = pickBestMatch(track, monoCandidates);
  if (monoMatch) {
    try {
      const url = await resolveMonochromeStream(monoMatch);
      return { url, qualityLabel: 'FLAC', resolvedFrom: 'monochrome' };
    } catch {
      // fall through to JioSaavn
    }
  }

  const saavnMatch = pickBestMatch(track, saavnCandidates);
  if (saavnMatch) {
    const url = resolveJioSaavnStream(saavnMatch, jioSaavnKbps);
    return { url, qualityLabel: saavnMatch.qualityLabel, resolvedFrom: 'jiosaavn' };
  }

  throw new Error(`Could not find a lossless or AAC stream for "${track.title}" on Monochrome or JioSaavn.`);
}

/**
 * Returns smart related / "Up Next" suggestions for any track.
 * Uses YouTube Music's Radio mix for ytm:* tracks (or resolves a videoId first for JioSaavn/Monochrome),
 * falling back to an artist search if Radio is unavailable.
 */
export async function fetchRelatedTracks(
  track: Track,
  excludeIds: Set<string> = new Set(),
  limit = 12,
): Promise<Track[]> {
  let radioTracks: Track[] = [];
  const primaryArtist = (track.artist.split(',')[0] || '').trim();

  if (track.source === 'ytmusic' && track.id.startsWith('ytm:')) {
    radioTracks = await fetchYouTubeMusicRadio(track.id.slice(4), limit + 6).catch(() => []);
  } else if (track.source !== 'local') {
    const query = `${normalize(track.title)} ${primaryArtist}`.trim();
    const hits = await searchYouTubeMusic(query, 3).catch(() => []);
    const matched = pickBestMatch(track, hits);
    if (matched && matched.id.startsWith('ytm:')) {
      radioTracks = await fetchYouTubeMusicRadio(matched.id.slice(4), limit + 6).catch(() => []);
    }
  }

  if (radioTracks.length < 4 && primaryArtist) {
    const fallback = await searchYouTubeMusic(`${primaryArtist} songs`, limit + 4).catch(() => []);
    radioTracks = [...radioTracks, ...fallback];
  }

  const seen = new Set<string>([track.id, ...excludeIds]);
  const out: Track[] = [];
  for (const t of radioTracks) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}
