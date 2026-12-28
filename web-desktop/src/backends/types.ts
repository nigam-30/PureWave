export type SourceId = 'ytmusic' | 'monochrome' | 'jiosaavn' | 'local';

export interface Track {
  id: string;
  source: SourceId;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  artworkUrl?: string;
  qualityLabel: string;
  streamUrl?: string;
  /** Encrypted JioSaavn media URL (decrypted on demand client-side) */
  encryptedUrl?: string;
  has320?: boolean;
  /** Monochrome server base URL that returned this track */
  serverUrl?: string;
  serverKind?: MonochromeKind;
  /** Which audio backend actually resolved this track during playback */
  resolvedFrom?: Exclude<SourceId, 'ytmusic'>;
}

export type MonochromeKind = 'conductor' | 'streamer' | 'relay';

export interface MonochromeServer {
  url: string;
  name: string;
  kind: MonochromeKind;
  builtIn?: boolean;
}

export interface LyricsLine {
  timeSec: number;
  text: string;
}

export interface LyricsResult {
  synced: LyricsLine[];
  plain: string | null;
  source: string;
}

export interface SourceSearchOutcome {
  source: SourceId;
  tracks: Track[];
  error?: string;
}

export interface ResolvedStream {
  url: string;
  qualityLabel: string;
  resolvedFrom: Exclude<SourceId, 'ytmusic'>;
}
