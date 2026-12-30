import { apiRequest } from '../platform';
import type { Track } from './types';

// YouTube Music InnerTube WEB_REMIX search (catalog only; playback resolves to Monochrome FLAC / JioSaavn AAC)
const YTM_SEARCH_URL = import.meta.env.DEV
  ? '/proxy/ytmusic/youtubei/v1/search?prettyPrint=false'
  : 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false';

const YTM_NEXT_URL = import.meta.env.DEV
  ? '/proxy/ytmusic/youtubei/v1/next?prettyPrint=false'
  : 'https://music.youtube.com/youtubei/v1/next?prettyPrint=false';

const SONGS_FILTER_PARAMS = 'EgWKAQIIAWoMEAMQBBAJEAoQBRAREBA=';

interface TextRun {
  text?: string;
}

interface FlexColumn {
  musicResponsiveListItemFlexColumnRenderer?: {
    text?: { runs?: TextRun[] };
  };
}

interface YtListItem {
  musicResponsiveListItemRenderer?: {
    playlistItemData?: { videoId?: string };
    flexColumns?: FlexColumn[];
    thumbnail?: {
      musicThumbnailRenderer?: {
        thumbnail?: { thumbnails?: Array<{ url?: string }> };
      };
    };
  };
}

function parseDurationSec(raw: string): number | undefined {
  const parts = raw.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

function upgradeThumb(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/=w\d+-h\d+-l\d+/i, '=w544-h544-l90');
}

export async function searchYouTubeMusic(query: string, limit = 15): Promise<Track[]> {
  const body = {
    context: {
      client: {
        clientName: 'WEB_REMIX',
        clientVersion: '1.20250101.01.00',
        hl: 'en',
        gl: 'IN',
      },
    },
    query: query.trim(),
    params: SONGS_FILTER_PARAMS,
  };

  const res = await apiRequest('ytmusic', YTM_SEARCH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  if (!res.ok) {
    throw new Error(`YouTube Music returned HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    contents?: {
      tabbedSearchResultsRenderer?: {
        tabs?: Array<{
          tabRenderer?: {
            content?: {
              sectionListRenderer?: {
                contents?: Array<{
                  musicShelfRenderer?: { contents?: YtListItem[] };
                }>;
              };
            };
          };
        }>;
      };
    };
  };

  const sections =
    json?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer
      ?.contents ?? [];
  const shelf = sections.find((s) => s.musicShelfRenderer)?.musicShelfRenderer;
  const items = shelf?.contents ?? [];

  return items.slice(0, limit).flatMap((entry) => {
    const renderer = entry.musicResponsiveListItemRenderer;
    const videoId = renderer?.playlistItemData?.videoId;
    const title = renderer?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
      ?.map((r) => r.text ?? '')
      .join('')
      .trim();
    if (!videoId || !title) return [];

    const subText =
      renderer?.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
        ?.map((r) => r.text ?? '')
        .join('')
        .trim() ?? '';

    const segments = subText.split('•').map((s) => s.trim()).filter(Boolean);
    const maybeDuration = segments.length > 0 && /^\d+:\d+(?::\d+)?$/.test(segments[segments.length - 1])
      ? segments.pop()
      : undefined;
    const artist = segments[0] || 'Unknown Artist';
    const album = segments.length > 1 ? segments[1] : undefined;

    const thumbs = renderer?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? [];
    const artworkUrl = upgradeThumb(thumbs[thumbs.length - 1]?.url);

    return [
      {
        id: `ytm:${videoId}`,
        source: 'ytmusic' as const,
        title,
        artist,
        album,
        durationSec: maybeDuration ? parseDurationSec(maybeDuration) : undefined,
        artworkUrl,
        qualityLabel: 'YT MUSIC',
      },
    ];
  });
}

interface PanelVideoRenderer {
  videoId?: string;
  title?: { runs?: TextRun[] };
  longBylineText?: { runs?: TextRun[] };
  shortBylineText?: { runs?: TextRun[] };
  lengthText?: { runs?: TextRun[] };
  thumbnail?: { thumbnails?: Array<{ url?: string }> };
}

/**
 * Fetches YouTube Music's built-in Radio / Up Next mix for a given videoId.
 * Returns catalog tracks that PureWave resolves to FLAC (Monochrome) or AAC 320 (JioSaavn).
 */
export async function fetchYouTubeMusicRadio(videoId: string, limit = 15): Promise<Track[]> {
  const cleanId = videoId.replace(/^ytm:/, '').trim();
  if (!cleanId) return [];

  const body = {
    context: {
      client: {
        clientName: 'WEB_REMIX',
        clientVersion: '1.20250101.01.00',
        hl: 'en',
        gl: 'IN',
      },
    },
    videoId: cleanId,
    playlistId: `RDAMVM${cleanId}`,
    isAudioOnly: true,
    tunerSettingValue: 'AUTOMIX_SETTING_NORMAL',
  };

  const res = await fetch(YTM_NEXT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`YouTube Music Radio returned HTTP ${res.status}`);
  }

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
                          playlistPanelVideoRenderer?: PanelVideoRenderer;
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

  const panelItems =
    json?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer
      ?.watchNextTabbedResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer
      ?.content?.playlistPanelRenderer?.contents ?? [];

  const seen = new Set<string>([cleanId]);
  const out: Track[] = [];

  for (const entry of panelItems) {
    const r = entry.playlistPanelVideoRenderer;
    const id = r?.videoId;
    if (!id || seen.has(id)) continue;

    const title = r?.title?.runs?.map((x) => x.text ?? '').join('').trim();
    if (!title) continue;

    const byline = (r?.longBylineText?.runs ?? r?.shortBylineText?.runs ?? [])
      .map((x) => x.text ?? '')
      .join('')
      .trim();
    const parts = byline.split('•').map((s) => s.trim()).filter(Boolean);
    const artist = parts[0] || 'Unknown Artist';
    const album = parts.length > 1 ? parts[1] : undefined;

    const lengthRaw = r?.lengthText?.runs?.map((x) => x.text ?? '').join('').trim();
    const thumbs = r?.thumbnail?.thumbnails ?? [];
    const artworkUrl = upgradeThumb(thumbs[thumbs.length - 1]?.url);

    seen.add(id);
    out.push({
      id: `ytm:${id}`,
      source: 'ytmusic',
      title,
      artist,
      album,
      durationSec: lengthRaw ? parseDurationSec(lengthRaw) : undefined,
      artworkUrl,
      qualityLabel: 'YT MUSIC',
    });

    if (out.length >= limit) break;
  }

  return out;
}
