import { searchJioSaavn } from './backends/jiosaavn';
import type { Track } from './backends/types';
import { searchYouTubeMusic } from './backends/ytmusic';
import { apiRequest, externalFetchText } from './platform';

export type LinkSource = 'spotify' | 'apple' | 'tidal' | 'deezer' | 'youtube';

export interface ImportedTrack {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  videoId?: string;
  thumbnailUrl?: string;
}

export interface ParsedPlaylistImport {
  sourceLabel: string;
  liked: ImportedTrack[];
  playlists: Record<string, ImportedTrack[]>;
  warnings: string[];
}

export interface ResolvedImportResult {
  liked: Track[];
  playlists: Array<{ name: string; description: string; tracks: Track[] }>;
  matchedCount: number;
  totalCount: number;
  unmatchedCount: number;
  warnings: string[];
}

const SPOTIFY_EMBED_LIMIT = 100;
const TIDAL_PUBLIC_TOKENS = ['CzET4vdadNUFQ5JU', '49YxHP3bDTGTjJA5'];
const FALLBACK_COUNTRIES = ['US', 'GB', 'DE', 'NO', 'JP'];
const SHORT_LINK_HOSTS = [
  'spotify.link',
  'spotify.app.link',
  'spoti.fi',
  'apple.co',
  'link.tidal.com',
  'deezer.page.link',
  'link.deezer.com',
  'dzr.page.link',
];

const SPOTIFY_REGEX =
  /(?:open\.spotify\.com\/(?:intl-[a-zA-Z-]+\/)?(?:embed\/)?(?:user\/[^/?#]+\/)?|spotify:(?:user:[^:]+:)?)(playlist|album|track)[/:]([A-Za-z0-9]{22})/i;
const APPLE_REGEX =
  /(?:music|geo\.music|beta\.music|classical\.music|itunes)\.apple\.com\/(?:([a-zA-Z]{2})\/)?(playlist|album|song)\/(?:[^/?#]+\/)?(pl\.[A-Za-z0-9._-]+|\d+)/i;
const APPLE_SONG_QUERY = /[?&]i=(\d+)/;
const TIDAL_REGEX =
  /(?:(?:listen|www)\.)?tidal\.com\/(?:browse\/)?(playlist|album|track)\/([0-9a-fA-F-]{36}|\d+)/i;
const DEEZER_REGEX = /deezer\.com\/(?:[a-zA-Z]{2}\/)?(playlist|album|track)\/(\d+)/i;
const YT_LIST_REGEX = /[?&]list=([A-Za-z0-9_-]+)/;
const YT_BROWSE_REGEX = /music\.youtube\.com\/(?:browse|playlist)\/((?:VL|MPREb_)?[A-Za-z0-9_-]+)/;
const YT_VIDEO_REGEX = /(?:youtu\.be\/|[?&]v=|music\.youtube\.com\/watch\?v=)([A-Za-z0-9_-]{11})/;
const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

const YTM_BROWSE_URL = import.meta.env.DEV
  ? '/proxy/ytmusic/youtubei/v1/browse?prettyPrint=false'
  : 'https://music.youtube.com/youtubei/v1/browse?prettyPrint=false';

const YTM_NEXT_URL = import.meta.env.DEV
  ? '/proxy/ytmusic/youtubei/v1/next?prettyPrint=false'
  : 'https://music.youtube.com/youtubei/v1/next?prettyPrint=false';

function proxiedUrl(url: string): string {
  if (!import.meta.env.DEV) return url;
  if (url.startsWith('https://open.spotify.com')) return url.replace('https://open.spotify.com', '/proxy/spotify');
  if (url.startsWith('https://music.apple.com')) return url.replace('https://music.apple.com', '/proxy/apple');
  if (url.startsWith('https://api.tidal.com')) return url.replace('https://api.tidal.com', '/proxy/tidal');
  if (url.startsWith('https://api.deezer.com')) return url.replace('https://api.deezer.com', '/proxy/deezer');
  return url;
}

export function detectLinkSource(link: string): LinkSource | null {
  const text = link.trim().toLowerCase();
  if (text.includes('spotify') || text.includes('spoti.fi')) return 'spotify';
  if (text.includes('music.apple.com') || text.includes('itunes.apple.com') || text.includes('apple.co/')) return 'apple';
  if (text.includes('tidal.com')) return 'tidal';
  if (text.includes('deezer') || text.includes('dzr.page.link')) return 'deezer';
  if (text.includes('youtube.com') || text.includes('youtu.be')) return 'youtube';
  return null;
}

export function linkSourceLabel(source: LinkSource): string {
  switch (source) {
    case 'spotify':
      return 'Spotify';
    case 'apple':
      return 'Apple Music';
    case 'tidal':
      return 'Tidal';
    case 'deezer':
      return 'Deezer';
    case 'youtube':
      return 'YouTube Music';
  }
}

function extractUrl(raw: string): string | null {
  const text = raw.trim();
  if (/^spotify:/i.test(text)) return text;
  const match = text.match(/https?:\/\/\S+/);
  return match ? match[0].replace(/[.,)"'>\]]+$/, '') : null;
}

function safeHttpsUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  return /^https:\/\//i.test(url) ? url : undefined;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getOkText(
  url: string,
  what: string,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<string> {
  const targetUrl = proxiedUrl(url);
  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await externalFetchText(targetUrl, { headers, signal });
    lastStatus = res.status;
    if (res.ok) return res.text;
    if (lastStatus === 404) throw new Error(`${what} playlist/track not found or is private.`);
    if (lastStatus === 429 || lastStatus === 502 || lastStatus === 503 || lastStatus === 504) {
      if (attempt < 2) {
        await delay(Math.min(6000, 1000 * (attempt + 1)));
        continue;
      }
    } else {
      throw new Error(`${what} returned HTTP ${lastStatus}.`);
    }
  }
  if (lastStatus === 429) throw new Error(`${what} is rate limiting requests right now. Please try again shortly.`);
  throw new Error(`${what} returned HTTP ${lastStatus}.`);
}

function metaContent(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const first = html.match(new RegExp(`<meta[^>]+(?:name|property)="${escaped}"[^>]+content="([^"]+)"`, 'i'))?.[1];
  const second = first
    ? undefined
    : html.match(new RegExp(`<meta[^>]+content="([^"]+)"[^>]+(?:name|property)="${escaped}"`, 'i'))?.[1];
  const val = first ?? second;
  if (!val) return undefined;
  return val
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

async function resolveShortLink(url: string, signal?: AbortSignal): Promise<string> {
  const res = await externalFetchText(url, { signal });
  const finalUrl = res.url || url;
  if ([SPOTIFY_REGEX, APPLE_REGEX, TIDAL_REGEX, DEEZER_REGEX, YT_LIST_REGEX].some((re) => re.test(finalUrl))) {
    return finalUrl;
  }
  const sp = res.text.match(SPOTIFY_REGEX);
  if (sp) return `https://open.spotify.com/${sp[1].toLowerCase()}/${sp[2]}`;
  const ap = res.text.match(APPLE_REGEX);
  if (ap) return `https://music.apple.com/${(ap[1] || 'us').toLowerCase()}/${ap[2].toLowerCase()}/${ap[3]}`;
  const td = res.text.match(TIDAL_REGEX);
  if (td) return `https://tidal.com/browse/${td[1].toLowerCase()}/${td[2]}`;
  const dz = res.text.match(DEEZER_REGEX);
  if (dz) return `https://www.deezer.com/${dz[1].toLowerCase()}/${dz[2]}`;
  return metaContent(res.text, 'og:url') ?? finalUrl;
}

// ---------- Spotify (public embed) ----------

function extractSpotifyEntity(html: string): Record<string, unknown> | null {
  const nextRaw = html.match(/<script[^>]*id="?_?_NEXT_DATA__"?[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (nextRaw) {
    try {
      const parsed = JSON.parse(nextRaw) as {
        props?: { pageProps?: { state?: { data?: { entity?: Record<string, unknown> } } } };
      };
      const entity = parsed?.props?.pageProps?.state?.data?.entity;
      if (entity) return entity;
    } catch {
      // try base64 initial-state below
    }
  }
  const stateRaw = html.match(/<script[^>]*id="?initial-state"?[^>]*>([\s\S]*?)<\/script>/i)?.[1]?.trim();
  if (stateRaw) {
    try {
      const binary = atob(stateRaw);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const decoded = new TextDecoder().decode(bytes);
      const parsed = JSON.parse(decoded) as {
        data?: { entity?: Record<string, unknown> };
        entity?: Record<string, unknown>;
      };
      return parsed?.data?.entity ?? parsed?.entity ?? null;
    } catch {
      return null;
    }
  }
  return null;
}

async function fetchSpotifyLink(url: string, signal?: AbortSignal): Promise<ParsedPlaylistImport> {
  const match = url.match(SPOTIFY_REGEX);
  if (!match) throw new Error('Paste a valid Spotify playlist, album, or track link.');
  const type = match[1].toLowerCase();
  const id = match[2];

  const html = await getOkText(`https://open.spotify.com/embed/${type}/${id}`, 'Spotify', {}, signal);
  const entity = extractSpotifyEntity(html);
  if (!entity) throw new Error(`Could not read this Spotify ${type}. Make sure it is public.`);

  const name =
    (typeof entity.name === 'string' && entity.name.trim()) ||
    (typeof entity.title === 'string' && entity.title.trim()) ||
    `Spotify ${type}`;
  const coverSources = (entity.coverArt as { sources?: Array<{ url?: string; width?: number }> } | undefined)?.sources ?? [];
  const bestCover = [...coverSources].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url;

  if (type === 'track') {
    const artists = Array.isArray(entity.artists)
      ? entity.artists
          .map((a) => (a && typeof a === 'object' ? String((a as { name?: string }).name ?? '') : ''))
          .filter(Boolean)
          .join(', ')
      : '';
    const subtitle = typeof entity.subtitle === 'string' ? entity.subtitle.replace(/\u00a0/g, ' ') : '';
    const durationMs = typeof entity.duration === 'number' ? entity.duration : undefined;
    return {
      sourceLabel: 'Spotify',
      liked: [],
      playlists: {
        [name]: [
          {
            title: name,
            artist: artists || subtitle,
            durationSec: durationMs ? Math.round(durationMs / 1000) : undefined,
            thumbnailUrl: safeHttpsUrl(bestCover),
          },
        ],
      },
      warnings: [],
    };
  }

  const rawList = Array.isArray(entity.trackList) ? entity.trackList : [];
  const tracks: ImportedTrack[] = rawList
    .map((item) => {
      const obj = item as { title?: unknown; subtitle?: unknown; duration?: unknown };
      const title = typeof obj?.title === 'string' ? obj.title.trim() : '';
      if (!title) return null;
      const artist = typeof obj?.subtitle === 'string' ? obj.subtitle.replace(/\u00a0/g, ' ').trim() : '';
      const durationMs = typeof obj?.duration === 'number' ? obj.duration : undefined;
      return {
        title,
        artist,
        album: type === 'album' ? name : undefined,
        durationSec: durationMs ? Math.round(durationMs / 1000) : undefined,
        thumbnailUrl: type === 'album' ? safeHttpsUrl(bestCover) : undefined,
      } as ImportedTrack;
    })
    .filter((t): t is ImportedTrack => Boolean(t));

  if (tracks.length === 0) {
    throw new Error(`No songs found in this Spotify ${type}. Make sure it is public.`);
  }
  const warnings =
    type === 'playlist' && tracks.length >= SPOTIFY_EMBED_LIMIT
      ? [`Spotify's public page only shows the first ${SPOTIFY_EMBED_LIMIT} tracks. For larger playlists, export a CSV via Exportify/TuneMyMusic and import the CSV.`]
      : [];
  return { sourceLabel: 'Spotify', liked: [], playlists: { [name]: tracks }, warnings };
}

// ---------- Apple Music (SSR serialized-server-data) ----------

function parseAppleHtml(html: string, type: string): ParsedPlaylistImport {
  const raw = html.match(/<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (!raw) throw new Error('Apple Music page did not include track data.');
  const root = JSON.parse(raw) as unknown;
  const page =
    (root as { data?: Array<{ data?: { sections?: Array<Record<string, unknown>> } }> })?.data?.[0]?.data ??
    (Array.isArray(root) ? (root[0] as { data?: { sections?: Array<Record<string, unknown>> } })?.data : undefined);
  const sections = page?.sections ?? [];
  if (sections.length === 0) throw new Error(`Could not read this Apple Music ${type}. It may be private.`);

  const headerSection = sections.find(
    (s) => s.itemKind === 'containerDetailHeaderLockup' || s.itemKind === 'songDetailHeaderLockup',
  );
  const headerItem = Array.isArray(headerSection?.items) ? (headerSection.items[0] as Record<string, unknown>) : undefined;
  const name = (typeof headerItem?.title === 'string' && headerItem.title.trim()) || `Apple Music ${type}`;
  const albumArtist =
    (headerItem?.subtitleLinks as Array<{ title?: string }> | undefined)?.[0]?.title ?? '';
  const declaredCount = typeof headerItem?.trackCount === 'number' ? headerItem.trackCount : undefined;
  const artTemplate = (headerItem?.artwork as { dictionary?: { url?: string } } | undefined)?.dictionary?.url;
  const cover = safeHttpsUrl(
    artTemplate
      ?.replace('{w}', '600')
      .replace('{h}', '600')
      .replace('{c}', 'bb')
      .replace('{f}', 'jpg'),
  );

  const trackKinds = new Set(['trackLockup', 'songLockup', 'musicTrackLockup']);
  const tracks: ImportedTrack[] = [];
  for (const sec of sections) {
    if (typeof sec.itemKind !== 'string' || !trackKinds.has(sec.itemKind)) continue;
    const items = Array.isArray(sec.items) ? sec.items : [];
    for (const rawItem of items) {
      const obj = rawItem as Record<string, unknown>;
      const title = typeof obj?.title === 'string' ? obj.title.trim() : '';
      if (!title) continue;
      const subLinks = Array.isArray(obj?.subtitleLinks) ? obj.subtitleLinks : [];
      const artists = subLinks
        .map((l) => (l && typeof l === 'object' ? String((l as { title?: string }).title ?? '') : ''))
        .filter(Boolean)
        .join(', ');
      const artist = (typeof obj?.artistName === 'string' && obj.artistName.trim()) || artists || albumArtist;
      const album =
        type === 'album'
          ? name
          : ((obj?.tertiaryLinks as Array<{ title?: string }> | undefined)?.[0]?.title ?? undefined);
      const durationMs = typeof obj?.duration === 'number' ? obj.duration : undefined;
      tracks.push({
        title,
        artist,
        album,
        durationSec: durationMs ? Math.round(durationMs / 1000) : undefined,
        thumbnailUrl: cover,
      });
    }
  }

  if (tracks.length === 0) throw new Error(`No songs found in this Apple Music ${type}.`);
  const warnings =
    declaredCount && declaredCount > tracks.length
      ? [`Apple Music returned ${tracks.length} of ${declaredCount} tracks on its public page.`]
      : [];
  return { sourceLabel: 'Apple Music', liked: [], playlists: { [name]: tracks }, warnings };
}

async function fetchAppleLink(url: string, signal?: AbortSignal): Promise<ParsedPlaylistImport> {
  const match = url.match(APPLE_REGEX);
  if (!match) throw new Error('Paste a valid Apple Music playlist, album, or song link.');
  const urlStorefront = match[1]?.toLowerCase();
  const rawType = match[2].toLowerCase();
  const rawId = match[3];
  const songParam = url.match(APPLE_SONG_QUERY)?.[1];
  const effectiveType = rawType === 'album' && songParam ? 'song' : rawType;
  const effectiveId = effectiveType === 'song' && songParam ? songParam : rawId;

  const storefronts = Array.from(new Set([urlStorefront, 'us', 'gb'].filter((s): s is string => Boolean(s))));
  let lastErr: unknown;
  for (const sf of storefronts) {
    const candidate =
      sf === urlStorefront && rawType === effectiveType
        ? url.split('#')[0]
        : `https://music.apple.com/${sf}/${effectiveType}/${effectiveId}`;
    try {
      const html = await getOkText(candidate, 'Apple Music', {}, signal);
      return parseAppleHtml(html, effectiveType);
    } catch (err) {
      if (signal?.aborted) throw err;
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Could not read this Apple Music link.');
}

// ---------- Tidal (public API with multi-country fallback) ----------

function tidalImage(uuid?: string): string | undefined {
  if (!uuid) return undefined;
  return safeHttpsUrl(`https://resources.tidal.com/images/${uuid.replace(/-/g, '/')}/640x640.jpg`);
}

function parseTidalTrack(
  obj: Record<string, unknown>,
  fallbackAlbum?: string,
  fallbackCover?: string,
): ImportedTrack | null {
  const rawTitle = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!rawTitle) return null;
  const version = typeof obj.version === 'string' ? obj.version.trim() : '';
  const title = version && !rawTitle.toLowerCase().includes(version.toLowerCase()) ? `${rawTitle} (${version})` : rawTitle;
  const artistsArr = Array.isArray(obj.artists) ? obj.artists : [];
  const artist =
    artistsArr
      .map((a) => (a && typeof a === 'object' ? String((a as { name?: string }).name ?? '') : ''))
      .filter(Boolean)
      .join(', ') ||
    ((obj.artist as { name?: string } | undefined)?.name ?? '');
  const albumObj = obj.album as { title?: string; cover?: string } | undefined;
  return {
    title,
    artist,
    album: albumObj?.title ?? fallbackAlbum,
    durationSec: typeof obj.duration === 'number' ? obj.duration : undefined,
    thumbnailUrl: tidalImage(albumObj?.cover) ?? fallbackCover,
  };
}

async function fetchTidalLink(url: string, signal?: AbortSignal): Promise<ParsedPlaylistImport> {
  const match = url.match(TIDAL_REGEX);
  if (!match) throw new Error('Paste a valid Tidal playlist, album, or track link.');
  const type = match[1].toLowerCase();
  const id = match[2];

  for (const token of TIDAL_PUBLIC_TOKENS) {
    const headers = { 'x-tidal-token': token, Accept: 'application/json' };
    for (const country of FALLBACK_COUNTRIES) {
      if (type === 'track') {
        const res = await externalFetchText(
          proxiedUrl(`https://api.tidal.com/v1/tracks/${id}?countryCode=${country}`),
          { headers, signal },
        );
        if (!res.ok) continue;
        const data = JSON.parse(res.text) as Record<string, unknown>;
        const track = parseTidalTrack(data);
        if (track) return { sourceLabel: 'Tidal', liked: [], playlists: { [track.title]: [track] }, warnings: [] };
        continue;
      }

      const metaRes = await externalFetchText(
        proxiedUrl(`https://api.tidal.com/v1/${type}s/${id}?countryCode=${country}`),
        { headers, signal },
      );
      if (!metaRes.ok) continue;
      const meta = JSON.parse(metaRes.text) as Record<string, unknown>;
      const name = (typeof meta.title === 'string' && meta.title.trim()) || `Tidal ${type}`;
      const cover = tidalImage(
        (meta.squareImage as string | undefined) ?? (meta.image as string | undefined) ?? (meta.cover as string | undefined),
      );
      const endpoint = type === 'playlist' ? 'items' : 'tracks';
      const tracks: ImportedTrack[] = [];
      let offset = 0;
      for (let page = 0; page < 50; page++) {
        const listRes = await externalFetchText(
          proxiedUrl(`https://api.tidal.com/v1/${type}s/${id}/${endpoint}?countryCode=${country}&limit=100&offset=${offset}`),
          { headers, signal },
        );
        if (!listRes.ok) break;
        const payload = JSON.parse(listRes.text) as { items?: Array<Record<string, unknown>>; totalNumberOfItems?: number };
        const items = payload.items ?? [];
        for (const entry of items) {
          if (type === 'playlist' && entry.type && entry.type !== 'track') continue;
          const trackObj = (type === 'playlist' ? (entry.item as Record<string, unknown>) : entry) ?? entry;
          const parsed = parseTidalTrack(trackObj, type === 'album' ? name : undefined, cover);
          if (parsed) tracks.push(parsed);
        }
        offset += items.length;
        if (items.length === 0 || (payload.totalNumberOfItems && offset >= payload.totalNumberOfItems)) break;
      }
      if (tracks.length > 0) {
        return { sourceLabel: 'Tidal', liked: [], playlists: { [name]: tracks }, warnings: [] };
      }
    }
  }

  throw new Error(`Could not read this Tidal ${type}. Make sure it is public.`);
}

// ---------- Deezer (public API with quota retry) ----------

async function deezerJson(url: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const text = await getOkText(url, 'Deezer', {}, signal);
    const obj = JSON.parse(text) as Record<string, unknown>;
    const err = obj.error as { code?: number; message?: string } | undefined;
    if (!err) return obj;
    if (err.code === 4 && attempt < 3) {
      await delay((attempt + 1) * 1500);
      continue;
    }
    throw new Error(
      err.message?.toLowerCase().includes('no data')
        ? 'This Deezer playlist/album is private or unavailable.'
        : `Deezer error: ${err.message || 'unknown'}`,
    );
  }
  throw new Error('Deezer is rate limiting requests right now.');
}

async function fetchDeezerLink(url: string, signal?: AbortSignal): Promise<ParsedPlaylistImport> {
  const match = url.match(DEEZER_REGEX);
  if (!match) throw new Error('Paste a valid Deezer playlist, album, or track link.');
  const type = match[1].toLowerCase();
  const id = match[2];

  if (type === 'track') {
    const info = await deezerJson(`https://api.deezer.com/track/${id}`, signal);
    const title = typeof info.title === 'string' ? info.title.trim() : '';
    if (!title) throw new Error('Could not read this Deezer track.');
    const artist = (info.artist as { name?: string } | undefined)?.name ?? '';
    const albumObj = info.album as { title?: string; cover_xl?: string } | undefined;
    return {
      sourceLabel: 'Deezer',
      liked: [],
      playlists: {
        [title]: [
          {
            title,
            artist,
            album: albumObj?.title,
            durationSec: typeof info.duration === 'number' ? info.duration : undefined,
            thumbnailUrl: safeHttpsUrl(albumObj?.cover_xl),
          },
        ],
      },
      warnings: [],
    };
  }

  const info = await deezerJson(`https://api.deezer.com/${type}/${id}`, signal);
  const name = (typeof info.title === 'string' && info.title.trim()) || `Deezer ${type}`;
  const cover = safeHttpsUrl((info.picture_xl as string | undefined) ?? (info.cover_xl as string | undefined));
  const tracks: ImportedTrack[] = [];
  let next: string | undefined = `https://api.deezer.com/${type}/${id}/tracks?limit=100`;
  for (let page = 0; page < 50 && next; page++) {
    const payload = await deezerJson(next, signal);
    const items = Array.isArray(payload.data) ? payload.data : [];
    for (const raw of items) {
      const obj = raw as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.trim() : '';
      if (!title) continue;
      const artist = (obj.artist as { name?: string } | undefined)?.name ?? '';
      const album = type === 'album' ? name : (obj.album as { title?: string } | undefined)?.title;
      tracks.push({
        title,
        artist,
        album,
        durationSec: typeof obj.duration === 'number' ? obj.duration : undefined,
        thumbnailUrl: cover,
      });
    }
    const nextUrl = typeof payload.next === 'string' ? payload.next : undefined;
    next = nextUrl && nextUrl.startsWith('https://api.deezer.com/') ? nextUrl : undefined;
  }

  if (tracks.length === 0) throw new Error(`No songs found in this Deezer ${type}.`);
  return { sourceLabel: 'Deezer', liked: [], playlists: { [name]: tracks }, warnings: [] };
}

// ---------- YouTube / YouTube Music (InnerTube WEB_REMIX browse / next) ----------

function parseDurationSec(raw?: string): number | undefined {
  if (!raw) return undefined;
  const parts = raw.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

function upgradeYtThumb(url?: string): string | undefined {
  if (!url) return undefined;
  return safeHttpsUrl(url.replace(/=w\d+-h\d+-l\d+/i, '=w544-h544-l90'));
}

function runsText(node?: { runs?: Array<{ text?: string }> }): string {
  return (node?.runs ?? []).map((r) => r.text ?? '').join('').trim();
}

function extractYtPlaylistItems(rawItems: unknown[]): ImportedTrack[] {
  const out: ImportedTrack[] = [];
  for (const entry of rawItems) {
    const r = (entry as { musicResponsiveListItemRenderer?: Record<string, unknown> })?.musicResponsiveListItemRenderer;
    if (!r) continue;
    const videoId =
      ((r.playlistItemData as { videoId?: string } | undefined)?.videoId) ??
      ((r.overlay as { musicItemThumbnailOverlayRenderer?: { content?: { musicPlayButtonRenderer?: { playNavigationEndpoint?: { watchEndpoint?: { videoId?: string } } } } } } | undefined)
        ?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId);
    const flex = (r.flexColumns as Array<{ musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Array<{ text?: string }> } } }> | undefined) ?? [];
    const title = runsText(flex[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
    if (!title) continue;
    const artistRaw = runsText(flex[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
    const artist = artistRaw.split('•')[0]?.trim() || 'Unknown Artist';
    const albumRaw = runsText(flex[2]?.musicResponsiveListItemFlexColumnRenderer?.text);
    const album = albumRaw && !/^\d+:\d+/.test(albumRaw) ? albumRaw : undefined;
    const fixed = (r.fixedColumns as Array<{ musicResponsiveListItemFixedColumnRenderer?: { text?: { runs?: Array<{ text?: string }> } } }> | undefined) ?? [];
    const durationSec = parseDurationSec(runsText(fixed[0]?.musicResponsiveListItemFixedColumnRenderer?.text));
    const thumbs =
      ((r.thumbnail as { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: Array<{ url?: string }> } } } | undefined)
        ?.musicThumbnailRenderer?.thumbnail?.thumbnails) ?? [];
    const thumbnailUrl = upgradeYtThumb(thumbs[thumbs.length - 1]?.url);
    out.push({
      title,
      artist,
      album,
      durationSec,
      videoId: videoId && YT_ID_REGEX.test(videoId) ? videoId : undefined,
      thumbnailUrl,
    });
  }
  return out;
}

async function ytmBrowse(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await apiRequest('ytmusic', YTM_BROWSE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      context: {
        client: {
          clientName: 'WEB_REMIX',
          clientVersion: '1.20250101.01.00',
          hl: 'en',
          gl: 'IN',
        },
      },
      ...body,
    },
  });
  if (!res.ok) throw new Error(`YouTube Music returned HTTP ${res.status}.`);
  return (await res.json()) as Record<string, unknown>;
}

async function fetchYouTubePlaylist(rawListId: string, signal?: AbortSignal): Promise<ParsedPlaylistImport> {
  const normalized = rawListId.replace(/^VL/, '');
  if (normalized.startsWith('RD') && !normalized.startsWith('RDCLAK')) {
    throw new Error('Dynamic YouTube auto-mixes cannot be imported. Paste a saved playlist link instead.');
  }

  const browseId = normalized.startsWith('MPREb_') ? normalized : `VL${normalized}`;
  const first = await ytmBrowse({ browseId });

  const header =
    (first.header as {
      musicDetailHeaderRenderer?: { title?: { runs?: Array<{ text?: string }> } };
      musicResponsiveHeaderRenderer?: { title?: { runs?: Array<{ text?: string }> } };
    } | undefined);
  const title =
    runsText(header?.musicResponsiveHeaderRenderer?.title) ||
    runsText(header?.musicDetailHeaderRenderer?.title) ||
    'YouTube Music Playlist';

  const findShelf = (obj: Record<string, unknown>) => {
    const twoCol = obj.contents as {
      twoColumnBrowseResultsRenderer?: {
        secondaryContents?: {
          sectionListRenderer?: {
            contents?: Array<{
              musicPlaylistShelfRenderer?: { contents?: unknown[]; continuations?: Array<{ nextContinuationData?: { continuation?: string } }> };
              musicShelfRenderer?: { contents?: unknown[]; continuations?: Array<{ nextContinuationData?: { continuation?: string } }> };
            }>;
          };
        };
      };
      singleColumnBrowseResultsRenderer?: {
        tabs?: Array<{
          tabRenderer?: {
            content?: {
              sectionListRenderer?: {
                contents?: Array<{
                  musicPlaylistShelfRenderer?: { contents?: unknown[]; continuations?: Array<{ nextContinuationData?: { continuation?: string } }> };
                  musicShelfRenderer?: { contents?: unknown[]; continuations?: Array<{ nextContinuationData?: { continuation?: string } }> };
                }>;
              };
            };
          };
        }>;
      };
    } | undefined;
    const sections =
      twoCol?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer?.contents ??
      twoCol?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ??
      [];
    for (const s of sections) {
      if (s.musicPlaylistShelfRenderer) return s.musicPlaylistShelfRenderer;
      if (s.musicShelfRenderer) return s.musicShelfRenderer;
    }
    return undefined;
  };

  const shelf = findShelf(first);
  const tracks: ImportedTrack[] = extractYtPlaylistItems(shelf?.contents ?? []);
  let continuation = shelf?.continuations?.[0]?.nextContinuationData?.continuation;
  const warnings: string[] = [];

  for (let page = 0; page < 15 && continuation; page++) {
    if (signal?.aborted) break;
    try {
      const next = await ytmBrowse({ continuation });
      const contContents =
        (next.continuationContents as {
          musicPlaylistShelfContinuation?: {
            contents?: unknown[];
            continuations?: Array<{ nextContinuationData?: { continuation?: string } }>;
          };
          sectionListContinuation?: {
            contents?: Array<{
              musicPlaylistShelfRenderer?: {
                contents?: unknown[];
                continuations?: Array<{ nextContinuationData?: { continuation?: string } }>;
              };
            }>;
          };
        } | undefined);
      const batch =
        contContents?.musicPlaylistShelfContinuation ??
        contContents?.sectionListContinuation?.contents?.[0]?.musicPlaylistShelfRenderer;
      if (!batch) break;
      tracks.push(...extractYtPlaylistItems(batch.contents ?? []));
      continuation = batch.continuations?.[0]?.nextContinuationData?.continuation;
    } catch {
      break;
    }
  }

  if (tracks.length === 0) {
    throw new Error('No songs found in this YouTube Music playlist. Make sure it is public or unlisted.');
  }
  if (continuation) {
    warnings.push(`Imported the first ${tracks.length} tracks from YouTube Music.`);
  }
  return { sourceLabel: 'YouTube Music', liked: [], playlists: { [title]: tracks }, warnings };
}

async function fetchYouTubeSingleTrack(videoId: string): Promise<ParsedPlaylistImport> {
  const res = await apiRequest('ytmusic', YTM_NEXT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      context: {
        client: { clientName: 'WEB_REMIX', clientVersion: '1.20250101.01.00', hl: 'en', gl: 'IN' },
      },
      videoId,
      isAudioOnly: true,
    },
  });
  if (res.ok) {
    const json = (await res.json()) as {
      contents?: {
        singleColumnMusicWatchNextResultsRenderer?: {
          tabbedRenderer?: {
            watchNextTabbedResultsRenderer?: {
              tabs?: Array<{
                tabRenderer?: {
                  content?: {
                    musicQueueRenderer?: {
                      content?: {
                        playlistPanelRenderer?: {
                          contents?: Array<{
                            playlistPanelVideoRenderer?: {
                              videoId?: string;
                              title?: { runs?: Array<{ text?: string }> };
                              longBylineText?: { runs?: Array<{ text?: string }> };
                              lengthText?: { runs?: Array<{ text?: string }> };
                              thumbnail?: { thumbnails?: Array<{ url?: string }> };
                            };
                          }>;
                        };
                      };
                    };
                  };
                };
              }>;
            };
          };
        };
      };
    };
    const r =
      json?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer
        ?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents?.[0]
        ?.playlistPanelVideoRenderer;
    const title = runsText(r?.title);
    if (title) {
      const artist = runsText(r?.longBylineText).split('•')[0]?.trim() || 'Unknown Artist';
      const thumbs = r?.thumbnail?.thumbnails ?? [];
      return {
        sourceLabel: 'YouTube Music',
        liked: [],
        playlists: {
          [title]: [
            {
              title,
              artist,
              durationSec: parseDurationSec(runsText(r?.lengthText)),
              videoId,
              thumbnailUrl: upgradeYtThumb(thumbs[thumbs.length - 1]?.url),
            },
          ],
        },
        warnings: [],
      };
    }
  }

  return {
    sourceLabel: 'YouTube Music',
    liked: [],
    playlists: {
      [`YouTube Track ${videoId}`]: [
        {
          title: `YouTube Track ${videoId}`,
          artist: 'Unknown Artist',
          videoId,
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        },
      ],
    },
    warnings: [],
  };
}

async function fetchYouTubeLink(url: string, signal?: AbortSignal): Promise<ParsedPlaylistImport> {
  const browseId = url.match(YT_BROWSE_REGEX)?.[1];
  const listId = url.match(YT_LIST_REGEX)?.[1];
  const videoId = url.match(YT_VIDEO_REGEX)?.[1];
  if (browseId && browseId.startsWith('MPREb_')) return fetchYouTubePlaylist(browseId, signal);
  if (listId) return fetchYouTubePlaylist(listId, signal);
  if (browseId) return fetchYouTubePlaylist(browseId, signal);
  if (videoId) return fetchYouTubeSingleTrack(videoId);
  throw new Error('Paste a valid YouTube or YouTube Music playlist, album, or track link.');
}

// ---------- Public link entry point ----------

export async function fetchPlaylistFromLink(rawInput: string, signal?: AbortSignal): Promise<ParsedPlaylistImport> {
  const extracted = extractUrl(rawInput);
  if (!extracted) throw new Error('That does not look like a playlist link.');

  const resolved = SHORT_LINK_HOSTS.some((h) => extracted.toLowerCase().includes(h))
    ? await resolveShortLink(extracted, signal)
    : extracted;

  const source = detectLinkSource(resolved) ?? detectLinkSource(extracted);
  if (!source) {
    throw new Error('Paste a Spotify, Apple Music, Tidal, Deezer, or YouTube Music playlist link.');
  }

  switch (source) {
    case 'spotify':
      return fetchSpotifyLink(resolved, signal);
    case 'apple':
      return fetchAppleLink(resolved, signal);
    case 'tidal':
      return fetchTidalLink(resolved, signal);
    case 'deezer':
      return fetchDeezerLink(resolved, signal);
    case 'youtube':
      return fetchYouTubeLink(resolved, signal);
  }
}

// ---------- CSV Import (TuneMyMusic / Exportify / Mochy CSV) ----------

function normalizeHeader(name: string): string {
  return name.replace(/^\ufeff/, '').trim().toLowerCase().replace(/[\s_]+/g, ' ');
}

function parseCsvRows(text: string): string[][] {
  const content = text.replace(/^\ufeff/, '');
  const headerLine = content.split('\n')[0] ?? '';
  const semiCount = (headerLine.match(/;/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const c = content[i];
    if (inQuotes) {
      if (c === '"' && content[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\r') {
      // skip CR
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function parseImportCsv(text: string, fallbackPlaylistName = 'Imported Playlist'): ParsedPlaylistImport {
  const rows = parseCsvRows(text).filter((r) => r.some((cell) => cell.trim().length > 0));
  if (rows.length === 0) {
    return { sourceLabel: 'CSV', liked: [], playlists: {}, warnings: [] };
  }

  const header = rows[0].map(normalizeHeader);
  const col = (...names: string[]): number => {
    for (const n of names) {
      const idx = header.indexOf(normalizeHeader(n));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const titleIdx = col('Track name', 'Track', 'Title', 'Song', 'Song name', 'Name');
  const artistIdx = col('Artist name', 'Artist name(s)', 'Artist', 'Artists', 'Artist names');
  const albumIdx = col('Album', 'Album name', 'Album title');
  const playlistIdx = col('Playlist name', 'Playlist');
  const typeIdx = col('Type');
  const durationMsIdx = col('Duration (ms)', 'Duration ms', 'Track duration (ms)');
  const durationIdx = col('Duration', 'Length', 'Time');
  const videoIdIdx = col('Video ID', 'YouTube ID', 'VideoId');
  const thumbnailIdx = col('Thumbnail', 'Thumbnail URL');

  if (titleIdx < 0) {
    throw new Error('Could not find a track title column in this CSV file.');
  }

  const liked: ImportedTrack[] = [];
  const playlists: Record<string, ImportedTrack[]> = {};

  for (const row of rows.slice(1)) {
    const cell = (idx: number): string | undefined => {
      if (idx < 0) return undefined;
      const val = row[idx]?.trim();
      return val ? val : undefined;
    };

    const type = cell(typeIdx)?.toLowerCase();
    const isLiked = type === 'favorite' || type === 'favorites' || type === 'liked' || type === 'liked songs';
    if (type && !isLiked && type !== 'playlist' && type !== 'track' && type !== 'song') continue;

    const playlistName = cell(playlistIdx) ?? fallbackPlaylistName;
    const title = cell(titleIdx);
    if (!title) {
      if (!isLiked && playlistIdx >= 0 && cell(playlistIdx)) {
        playlists[playlistName] = playlists[playlistName] ?? [];
      }
      continue;
    }

    const rawVideoId = cell(videoIdIdx);
    const videoId = rawVideoId && YT_ID_REGEX.test(rawVideoId) ? rawVideoId : undefined;
    const artist = cell(artistIdx) ?? '';
    if (!artist && !videoId) continue;

    const msVal = Number(cell(durationMsIdx));
    const durationSec =
      Number.isFinite(msVal) && msVal > 0
        ? Math.round(msVal / 1000)
        : parseDurationSec(cell(durationIdx));

    const track: ImportedTrack = {
      title,
      artist,
      album: cell(albumIdx),
      durationSec,
      videoId,
      thumbnailUrl: safeHttpsUrl(cell(thumbnailIdx)),
    };

    if (isLiked) {
      liked.push(track);
    } else {
      playlists[playlistName] = playlists[playlistName] ?? [];
      playlists[playlistName].push(track);
    }
  }

  return { sourceLabel: 'CSV', liked, playlists, warnings: [] };
}

// ---------- Track Matching into Playable PureWave Tracks ----------

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickBestCandidate(target: ImportedTrack, candidates: Track[]): Track | null {
  if (candidates.length === 0) return null;
  const targetTitle = normalizeText(target.title);
  const targetArtist = normalizeText(target.artist.split(',')[0] || '');

  let best: Track | null = null;
  let bestScore = -1;

  for (const c of candidates) {
    const ct = normalizeText(c.title);
    const ca = normalizeText(c.artist);
    let score = 0;
    if (ct === targetTitle) score += 6;
    else if (targetTitle && (ct.includes(targetTitle) || targetTitle.includes(ct))) score += 3;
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
  return bestScore >= 3 ? best : null;
}

function sourceBadgeLabel(sourceLabel: string): string {
  const upper = sourceLabel.trim().toUpperCase();
  if (upper === 'YOUTUBE MUSIC') return 'YT MUSIC';
  return upper || 'IMPORTED';
}

async function matchSingleTrack(item: ImportedTrack, sourceLabel: string): Promise<Track | null> {
  const badge = sourceBadgeLabel(sourceLabel);

  if (item.videoId) {
    return {
      id: `ytm:${item.videoId}`,
      source: 'ytmusic',
      title: item.title,
      artist: item.artist || 'Unknown Artist',
      album: item.album,
      durationSec: item.durationSec,
      artworkUrl: item.thumbnailUrl,
      qualityLabel: badge,
    };
  }

  const query = `${item.title} ${item.artist.split(',')[0] ?? ''}`.trim();
  if (!query) return null;

  const ytmHits = await searchYouTubeMusic(query, 5).catch(() => [] as Track[]);
  const ytmMatch = pickBestCandidate(item, ytmHits);
  if (ytmMatch) {
    return {
      ...ytmMatch,
      title: item.title,
      artist: item.artist || ytmMatch.artist,
      album: item.album ?? ytmMatch.album,
      durationSec: item.durationSec ?? ytmMatch.durationSec,
      artworkUrl: item.thumbnailUrl ?? ytmMatch.artworkUrl,
      qualityLabel: badge,
    };
  }

  const saavnHits = await searchJioSaavn(query, 5).catch(() => [] as Track[]);
  const saavnMatch = pickBestCandidate(item, saavnHits);
  if (saavnMatch) {
    return {
      ...saavnMatch,
      title: item.title,
      artist: item.artist || saavnMatch.artist,
      album: item.album ?? saavnMatch.album,
      durationSec: item.durationSec ?? saavnMatch.durationSec,
      artworkUrl: item.thumbnailUrl ?? saavnMatch.artworkUrl,
      qualityLabel: badge,
    };
  }

  return null;
}

export async function resolveParsedImport(
  parsed: ParsedPlaylistImport,
  onProgress?: (done: number, total: number, currentTitle: string) => void,
  signal?: AbortSignal,
): Promise<ResolvedImportResult> {
  const jobs: Array<{ target: 'liked' | string; item: ImportedTrack }> = [];
  for (const item of parsed.liked) jobs.push({ target: 'liked', item });
  for (const [name, list] of Object.entries(parsed.playlists)) {
    for (const item of list) jobs.push({ target: name, item });
  }

  const total = jobs.length;
  let done = 0;
  let matchedCount = 0;
  let unmatchedCount = 0;

  const likedOut: Track[] = [];
  const playlistBuckets: Record<string, Track[]> = {};
  for (const name of Object.keys(parsed.playlists)) playlistBuckets[name] = [];

  const concurrency = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < jobs.length && !signal?.aborted) {
      const idx = cursor++;
      const job = jobs[idx];
      const matched = await matchSingleTrack(job.item, parsed.sourceLabel);
      done++;
      if (matched) {
        matchedCount++;
        if (job.target === 'liked') likedOut.push(matched);
        else playlistBuckets[job.target].push(matched);
      } else {
        unmatchedCount++;
      }
      onProgress?.(done, total, job.item.title);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, jobs.length)) }, worker));

  const dedupe = (tracks: Track[]) => {
    const seen = new Set<string>();
    return tracks.filter((t) => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  };

  return {
    liked: dedupe(likedOut),
    playlists: Object.entries(playlistBuckets).map(([name, tracks]) => ({
      name,
      description: `Imported from ${parsed.sourceLabel}`,
      tracks: dedupe(tracks),
    })),
    matchedCount,
    totalCount: total,
    unmatchedCount,
    warnings: parsed.warnings,
  };
}
