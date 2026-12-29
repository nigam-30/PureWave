import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Disc3,
  Download,
  FolderOpen,
  Heart,
  Home,
  ListMusic,
  ListPlus,
  Mic2,
  Pause,
  Play,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { fetchLyrics } from './backends/lrclib';
import {
  isAllowedServerUrl,
  loadMonochromeServers,
  saveCustomMonochromeServers,
} from './backends/monochrome';
import { resolveTrackStream, searchAllSources } from './backends/router';
import type {
  LyricsResult,
  MonochromeKind,
  MonochromeServer,
  Track,
} from './backends/types';
import { LegalView } from './LegalView';
import {
  loadLiked,
  loadPlaylists,
  loadRecent,
  saveLiked,
  savePlaylists,
  saveRecent,
  stripTransientUrl,
  type Playlist,
} from './storage';

type Tab = 'home' | 'search' | 'playlists' | 'queue' | 'lyrics' | 'local' | 'settings' | 'legal';

const MOODS = [
  { id: 'trending', label: 'Trending India', query: 'top trending hindi songs 2026' },
  { id: 'bollywood', label: 'Bollywood Classics', query: 'evergreen bollywood hits' },
  { id: 'lofi', label: 'Lo-Fi Chill', query: 'lofi chill beats study' },
  { id: 'english', label: 'Global Hits', query: 'top pop hits english' },
  { id: 'punjabi', label: 'Punjabi', query: 'trending punjabi songs' },
  { id: 'late-night', label: 'Late Night', query: 'late night acoustic hindi' },
  { id: 'rock', label: 'Alt & Rock', query: 'indie rock favorites' },
];

function fmtTime(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return '0:00';
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function App() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [tab, setTab] = useState<Tab>('home');

  // Home state
  const [activeMood, setActiveMood] = useState(MOODS[0]);
  const [homeTracks, setHomeTracks] = useState<Track[]>([]);
  const [homeLoading, setHomeLoading] = useState(false);

  // Search state
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Track[]>([]);
  const [sourceNotices, setSourceNotices] = useState<string[]>([]);

  // Library state (persisted in localStorage)
  const [playlists, setPlaylists] = useState<Playlist[]>(() => loadPlaylists());
  const [likedTracks, setLikedTracks] = useState<Track[]>(() => loadLiked());
  const [recentTracks, setRecentTracks] = useState<Track[]>(() => loadRecent());
  const [openPlaylistId, setOpenPlaylistId] = useState<string | null>(null); // 'liked' or playlist.id
  const [newPlName, setNewPlName] = useState('');
  const [newPlDesc, setNewPlDesc] = useState('');
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Local files
  const [localTracks, setLocalTracks] = useState<Track[]>([]);

  // Queue & Playback
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);

  // Lyrics
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);

  // Settings
  const [enableYtMusic, setEnableYtMusic] = useState(true);
  const [enableMonochrome, setEnableMonochrome] = useState(true);
  const [enableJioSaavn, setEnableJioSaavn] = useState(true);
  const [jioSaavnKbps, setJioSaavnKbps] = useState<320 | 160 | 96>(320);
  const [servers, setServers] = useState<MonochromeServer[]>(() => loadMonochromeServers());
  const [newServerUrl, setNewServerUrl] = useState('');
  const [newServerKind, setNewServerKind] = useState<MonochromeKind>('conductor');

  const currentTrack = currentIndex >= 0 ? queue[currentIndex] : null;
  const likedIds = useMemo(() => new Set(likedTracks.map((t) => t.id)), [likedTracks]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  useEffect(() => {
    savePlaylists(playlists);
  }, [playlists]);

  useEffect(() => {
    saveLiked(likedTracks);
  }, [likedTracks]);

  useEffect(() => {
    saveRecent(recentTracks);
  }, [recentTracks]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  // Auto-load Home feed when mood changes
  useEffect(() => {
    let cancelled = false;
    setHomeLoading(true);
    searchAllSources(activeMood.query, servers, {
      ytmusic: enableYtMusic,
      monochrome: enableMonochrome,
      jiosaavn: enableJioSaavn,
    })
      .then((outcomes) => {
        if (cancelled) return;
        const mixed = outcomes.flatMap((o) => o.tracks.slice(0, 8));
        setHomeTracks(mixed.slice(0, 18));
      })
      .finally(() => {
        if (!cancelled) setHomeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeMood.id]);

  // Fetch synced lyrics whenever track changes
  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    setLyricsLoading(true);
    fetchLyrics(currentTrack)
      .then((res) => {
        if (!cancelled) setLyrics(res);
      })
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id]);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced.length) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (currentTime >= lyrics.synced[i].timeSec) idx = i;
      else break;
    }
    return idx;
  }, [lyrics, currentTime]);

  async function handleSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setTab('search');
    setSearching(true);
    setSourceNotices([]);
    setPlaybackError(null);
    try {
      const outcomes = await searchAllSources(trimmed, servers, {
        ytmusic: enableYtMusic,
        monochrome: enableMonochrome,
        jiosaavn: enableJioSaavn,
      });
      const combined = outcomes.flatMap((o) => o.tracks);
      const notices = outcomes
        .filter((o) => o.error)
        .map((o) => {
          const label =
            o.source === 'ytmusic' ? 'YouTube Music' : o.source === 'monochrome' ? 'Monochrome' : 'JioSaavn';
          return `${label}: ${o.error}`;
        });
      setResults(combined);
      setSourceNotices(notices);
    } finally {
      setSearching(false);
    }
  }

  async function playTrackAt(list: Track[], index: number) {
    const track = list[index];
    if (!track || !audioRef.current) return;
    setQueue(list);
    setCurrentIndex(index);
    setPlaybackError(null);
    setIsLoadingStream(true);
    try {
      const resolved = await resolveTrackStream(track, servers, jioSaavnKbps);
      const updatedTrack: Track = {
        ...track,
        qualityLabel: resolved.qualityLabel,
        resolvedFrom: resolved.resolvedFrom,
      };
      setQueue((prev) => prev.map((item, i) => (i === index ? updatedTrack : item)));
      setRecentTracks((prev) => {
        const clean = stripTransientUrl(updatedTrack);
        return [clean, ...prev.filter((t) => t.id !== clean.id)].slice(0, 20);
      });
      audioRef.current.src = resolved.url;
      await audioRef.current.play();
      setIsPlaying(true);
    } catch (err) {
      setIsPlaying(false);
      setPlaybackError(err instanceof Error ? err.message : 'Unable to start stream.');
    } finally {
      setIsLoadingStream(false);
    }
  }

  function addToQueue(track: Track) {
    setQueue((prev) => [...prev, track]);
    showToast(`Added "${track.title}" to queue`);
  }

  function toggleLike(track: Track) {
    setLikedTracks((prev) => {
      if (prev.some((t) => t.id === track.id)) {
        showToast('Removed from Liked Songs');
        return prev.filter((t) => t.id !== track.id);
      }
      showToast('Added to Liked Songs');
      return [stripTransientUrl(track), ...prev];
    });
  }

  function createPlaylist(e: React.FormEvent) {
    e.preventDefault();
    const name = newPlName.trim();
    if (!name) return;
    const pl: Playlist = {
      id: `pl-${Date.now()}`,
      name,
      description: newPlDesc.trim() || 'Custom PureWave playlist',
      createdAt: Date.now(),
      tracks: [],
    };
    setPlaylists((prev) => [pl, ...prev]);
    setNewPlName('');
    setNewPlDesc('');
    showToast(`Created playlist "${name}"`);
  }

  function addTrackToPlaylist(playlistId: string, track: Track) {
    const clean = stripTransientUrl(track);
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        if (pl.tracks.some((t) => t.id === clean.id)) {
          showToast(`Already in "${pl.name}"`);
          return pl;
        }
        showToast(`Added to "${pl.name}"`);
        return { ...pl, tracks: [clean, ...pl.tracks] };
      }),
    );
    setPickerTrack(null);
  }

  function removeTrackFromPlaylist(playlistId: string, trackId: string) {
    if (playlistId === 'liked') {
      setLikedTracks((prev) => prev.filter((t) => t.id !== trackId));
      return;
    }
    setPlaylists((prev) =>
      prev.map((pl) => (pl.id === playlistId ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId) } : pl)),
    );
  }

  function deletePlaylist(playlistId: string) {
    setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
    if (openPlaylistId === playlistId) setOpenPlaylistId(null);
    showToast('Playlist deleted');
  }

  function exportPlaylistsBackup() {
    const data = JSON.stringify({ app: 'PureWave', exportedAt: new Date().toISOString(), liked: likedTracks, playlists }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'purewave-playlists-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Playlists backup exported');
  }

  function togglePlayPause() {
    if (!audioRef.current || !currentTrack) return;
    if (audioRef.current.paused) audioRef.current.play().catch(() => {});
    else audioRef.current.pause();
  }

  function stepTrack(delta: number) {
    if (queue.length === 0) return;
    const next = (currentIndex + delta + queue.length) % queue.length;
    void playTrackAt(queue, next);
  }

  function handleLocalFiles(files: FileList | null) {
    if (!files) return;
    const added: Track[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('audio/') && !/\.(flac|mp3|m4a|aac|ogg|opus|wav)$/i.test(file.name)) continue;
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const parts = cleanName.split(' - ');
      const ext = file.name.split('.').pop()?.toUpperCase() || 'AUDIO';
      added.push({
        id: `local:${Date.now()}:${file.name}`,
        source: 'local',
        title: parts.length > 1 ? parts.slice(1).join(' - ') : cleanName,
        artist: parts.length > 1 ? parts[0] : 'Local File',
        qualityLabel: ext,
        streamUrl: URL.createObjectURL(file),
      });
    }
    if (added.length > 0) setLocalTracks((prev) => [...added, ...prev]);
  }

  function addCustomServer() {
    const raw = newServerUrl.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const u = new URL(normalized);
      if (!isAllowedServerUrl(u.href)) {
        showToast('Only https:// servers are allowed (or http://localhost).');
        return;
      }
      const entry: MonochromeServer = {
        url: u.origin + u.pathname.replace(/\/+$/, ''),
        name: u.host,
        kind: newServerKind,
      };
      const next = [entry, ...servers.filter((s) => s.url !== entry.url)];
      setServers(next);
      saveCustomMonochromeServers(next);
      setNewServerUrl('');
    } catch {
      showToast('Enter a valid server URL.');
    }
  }

  function removeCustomServer(url: string) {
    const next = servers.filter((s) => s.builtIn || s.url !== url);
    setServers(next);
    saveCustomMonochromeServers(next);
  }

  const openedPlaylist: Playlist | null = useMemo(() => {
    if (openPlaylistId === 'liked') {
      return { id: 'liked', name: 'Liked Songs', description: 'Tracks you hearted in PureWave', createdAt: 0, tracks: likedTracks };
    }
    return playlists.find((p) => p.id === openPlaylistId) ?? null;
  }, [openPlaylistId, likedTracks, playlists]);

  function renderTrackRow(track: Track, idx: number, list: Track[], onRemove?: () => void) {
    const liked = likedIds.has(track.id);
    return (
      <div
        key={`${track.id}-${idx}`}
        className={`track-row with-actions ${currentTrack?.id === track.id ? 'playing' : ''}`}
        onClick={() => void playTrackAt(list, idx)}
      >
        {track.artworkUrl ? (
          <img className="track-art" src={track.artworkUrl} alt="" />
        ) : (
          <div className="track-art"><Disc3 size={20} /></div>
        )}
        <div className="track-meta">
          <div className="track-title">{track.title}</div>
          <div className="track-sub">
            {track.artist}
            {track.album ? ` • ${track.album}` : ''}
          </div>
        </div>
        <span className={`badge ${track.resolvedFrom ?? track.source}`}>{track.qualityLabel}</span>
        <span className="duration">{fmtTime(track.durationSec)}</span>
        <div className="track-row-actions">
          <button
            className={`icon-btn ${liked ? 'heart-active' : ''}`}
            title={liked ? 'Unlike' : 'Like'}
            onClick={(e) => {
              e.stopPropagation();
              toggleLike(track);
            }}
          >
            <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
          </button>
          <button
            className="icon-btn"
            title="Add to playlist"
            onClick={(e) => {
              e.stopPropagation();
              setPickerTrack(track);
            }}
          >
            <ListPlus size={16} />
          </button>
          <button
            className="icon-btn"
            title="Add to queue"
            onClick={(e) => {
              e.stopPropagation();
              addToQueue(track);
            }}
          >
            <Plus size={16} />
          </button>
          {onRemove && (
            <button
              className="icon-btn"
              title="Remove"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => stepTrack(1)}
      />

      <aside className="sidebar">
        <div className="brand">
          <img src="./purewave-logo.svg" alt="PureWave logo" />
          <div>
            <div className="brand-title">PureWave</div>
            <div className="brand-sub">Hi-Fi Client • Web &amp; Desktop</div>
          </div>
        </div>

        <nav className="nav">
          <button className={`nav-btn ${tab === 'home' ? 'active' : ''}`} onClick={() => setTab('home')}>
            <Home size={18} /> Home
          </button>
          <button className={`nav-btn ${tab === 'search' ? 'active' : ''}`} onClick={() => setTab('search')}>
            <Search size={18} /> Search
          </button>
          <button
            className={`nav-btn ${tab === 'playlists' ? 'active' : ''}`}
            onClick={() => {
              setTab('playlists');
              setOpenPlaylistId(null);
            }}
          >
            <ListMusic size={18} /> Playlists ({playlists.length + 1})
          </button>
          <button className={`nav-btn ${tab === 'queue' ? 'active' : ''}`} onClick={() => setTab('queue')}>
            <ListPlus size={18} /> Queue ({queue.length})
          </button>
          <button className={`nav-btn ${tab === 'lyrics' ? 'active' : ''}`} onClick={() => setTab('lyrics')}>
            <Mic2 size={18} /> Lyrics
          </button>
          <button className={`nav-btn ${tab === 'local' ? 'active' : ''}`} onClick={() => setTab('local')}>
            <FolderOpen size={18} /> Local Files ({localTracks.length})
          </button>
          <button className={`nav-btn ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
            <Settings size={18} /> Settings
          </button>
          <button className={`nav-btn ${tab === 'legal' ? 'active' : ''}`} onClick={() => setTab('legal')}>
            <ShieldCheck size={18} /> About &amp; Legal
          </button>
        </nav>

        <div className="credit-box">
          <strong>PureWave</strong> is 100% client-side &amp; GPL-3.0 open source.
          <br />
          Forked from{' '}
          <a href="https://github.com/realidkroo/mochy-music" target="_blank" rel="noreferrer">
            Mochy Music
          </a>{' '}
          by realidkroo. Uses YouTube Music, Monochrome, JioSaavn &amp; LRCLib.
        </div>
      </aside>

      <main className="main">
        {playbackError && <div className="notice error">{playbackError}</div>}

        {tab === 'home' && (
          <>
            <div className="home-hero">
              <div>
                <h1 className="greeting">{getGreeting()}</h1>
                <p className="greeting-sub">Discover lossless FLAC &amp; Hi-Fi streams right from your device.</p>
              </div>
              <form className="search-bar" style={{ marginBottom: 0, width: '100%', maxWidth: 420 }} onSubmit={handleSearch}>
                <div className="search-input-wrap">
                  <Search size={16} color="#94a3b8" />
                  <input
                    className="search-input"
                    style={{ height: 40 }}
                    placeholder="Quick search any song…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <button className="btn-primary" style={{ height: 40 }} type="submit">Go</button>
              </form>
            </div>

            <div className="mood-row">
              {MOODS.map((m) => (
                <button
                  key={m.id}
                  className={`mood-chip ${activeMood.id === m.id ? 'active' : ''}`}
                  onClick={() => setActiveMood(m)}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="section-title">Quick Picks — {activeMood.label}</div>
            {homeLoading ? (
              <div className="notice">Loading {activeMood.label} tracks…</div>
            ) : (
              <div className="card-grid">
                {homeTracks.map((track, idx) => {
                  const liked = likedIds.has(track.id);
                  return (
                    <div key={track.id} className="music-card" onClick={() => void playTrackAt(homeTracks, idx)}>
                      <div className="card-art-wrap">
                        {track.artworkUrl ? <img src={track.artworkUrl} alt="" /> : <Disc3 size={34} />}
                        <button
                          className="card-play-fab"
                          onClick={(e) => {
                            e.stopPropagation();
                            void playTrackAt(homeTracks, idx);
                          }}
                        >
                          <Play size={16} fill="currentColor" />
                        </button>
                      </div>
                      <div>
                        <div className="card-title">{track.title}</div>
                        <div className="card-sub">{track.artist}</div>
                      </div>
                      <div className="card-footer">
                        <span className={`badge ${track.source}`}>{track.qualityLabel}</span>
                        <div style={{ display: 'flex' }}>
                          <button
                            className={`icon-btn ${liked ? 'heart-active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLike(track);
                            }}
                          >
                            <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
                          </button>
                          <button
                            className="icon-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPickerTrack(track);
                            }}
                          >
                            <ListPlus size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {recentTracks.length > 0 && (
              <>
                <div className="section-title">Recently Played</div>
                <div className="track-list" style={{ marginBottom: 26 }}>
                  {recentTracks.slice(0, 6).map((t, i) => renderTrackRow(t, i, recentTracks))}
                </div>
              </>
            )}

            <div className="section-title">Your Playlists</div>
            <div className="playlist-grid">
              <div
                className="playlist-card liked"
                onClick={() => {
                  setTab('playlists');
                  setOpenPlaylistId('liked');
                }}
              >
                <div className="playlist-cover"><Heart size={24} color="#fb7185" fill="#fb7185" /></div>
                <div className="card-title">Liked Songs</div>
                <div className="card-sub">{likedTracks.length} tracks</div>
              </div>
              {playlists.slice(0, 4).map((pl) => (
                <div
                  key={pl.id}
                  className="playlist-card"
                  onClick={() => {
                    setTab('playlists');
                    setOpenPlaylistId(pl.id);
                  }}
                >
                  <div className="playlist-cover"><ListMusic size={24} color="#a78bfa" /></div>
                  <div className="card-title">{pl.name}</div>
                  <div className="card-sub">{pl.tracks.length} tracks</div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'search' && (
          <>
            <form className="search-bar" onSubmit={handleSearch}>
              <div className="search-input-wrap">
                <Search size={18} color="#94a3b8" />
                <input
                  className="search-input"
                  placeholder="Search songs on YouTube Music, Monochrome FLAC & JioSaavn…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <button className="btn-primary" type="submit" disabled={searching}>
                {searching ? 'Searching…' : 'Search'}
              </button>
            </form>

            {sourceNotices.map((msg, i) => (
              <div className="notice" key={i}>{msg}</div>
            ))}

            <div className="section-title">
              {results.length > 0 ? `Results (${results.length})` : 'PureWave Search'}
            </div>

            {results.length === 0 && !searching && (
              <div className="notice">
                Searches <strong>YouTube Music</strong> (InnerTube catalog), <strong>Monochrome</strong> (lossless FLAC),
                and <strong>JioSaavn</strong> (AAC up to 320 kbps). Clicking any YouTube Music track automatically plays
                the best <strong>FLAC</strong> or <strong>AAC 320</strong> match.
              </div>
            )}

            <div className="track-list">{results.map((t, idx) => renderTrackRow(t, idx, results))}</div>
          </>
        )}

        {tab === 'playlists' && !openedPlaylist && (
          <>
            <div className="playlist-header">
              <div className="section-title" style={{ marginBottom: 0 }}>Your Playlists</div>
              <button className="btn-secondary" onClick={exportPlaylistsBackup} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Download size={14} /> Export JSON
              </button>
            </div>

            <form className="create-form" onSubmit={createPlaylist}>
              <input
                className="server-input"
                placeholder="New playlist name (e.g. Gym, Road Trip)…"
                value={newPlName}
                onChange={(e) => setNewPlName(e.target.value)}
              />
              <input
                className="server-input"
                placeholder="Short description (optional)"
                value={newPlDesc}
                onChange={(e) => setNewPlDesc(e.target.value)}
              />
              <button className="btn-primary" type="submit" style={{ height: 36, padding: '0 16px' }}>
                + Create
              </button>
            </form>

            <div className="playlist-grid">
              <div className="playlist-card liked" onClick={() => setOpenPlaylistId('liked')}>
                <div className="playlist-cover"><Heart size={24} color="#fb7185" fill="#fb7185" /></div>
                <div className="card-title">Liked Songs</div>
                <div className="card-sub">{likedTracks.length} saved tracks</div>
              </div>

              {playlists.map((pl) => (
                <div key={pl.id} className="playlist-card" onClick={() => setOpenPlaylistId(pl.id)}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div className="playlist-cover"><ListMusic size={24} color="#a78bfa" /></div>
                    <button
                      className="icon-btn"
                      title="Delete playlist"
                      onClick={(e) => {
                        e.stopPropagation();
                        deletePlaylist(pl.id);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div className="card-title">{pl.name}</div>
                  <div className="card-sub">{pl.description}</div>
                  <div className="card-sub" style={{ color: '#bae6fd' }}>{pl.tracks.length} tracks</div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'playlists' && openedPlaylist && (
          <>
            <div className="playlist-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button className="btn-secondary" onClick={() => setOpenPlaylistId(null)}>
                  <ArrowLeft size={15} />
                </button>
                <div>
                  <div className="section-title" style={{ marginBottom: 2 }}>{openedPlaylist.name}</div>
                  <div className="card-sub">{openedPlaylist.description} • {openedPlaylist.tracks.length} tracks</div>
                </div>
              </div>
              <div className="playlist-actions">
                {openedPlaylist.tracks.length > 0 && (
                  <button
                    className="btn-primary"
                    style={{ height: 36, padding: '0 16px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    onClick={() => void playTrackAt(openedPlaylist.tracks, 0)}
                  >
                    <Play size={14} fill="currentColor" /> Play All
                  </button>
                )}
                {openedPlaylist.id !== 'liked' && (
                  <button className="btn-secondary" onClick={() => deletePlaylist(openedPlaylist.id)}>
                    Delete Playlist
                  </button>
                )}
              </div>
            </div>

            {openedPlaylist.tracks.length === 0 ? (
              <div className="notice">
                This playlist is empty. Click the <strong>+ Playlist</strong> icon (or heart) on any song in{' '}
                <strong>Home</strong> or <strong>Search</strong> to add tracks here.
              </div>
            ) : (
              <div className="track-list">
                {openedPlaylist.tracks.map((t, i) =>
                  renderTrackRow(t, i, openedPlaylist.tracks, () => removeTrackFromPlaylist(openedPlaylist.id, t.id)),
                )}
              </div>
            )}
          </>
        )}

        {tab === 'queue' && (
          <>
            <div className="section-title">Playback Queue</div>
            {queue.length === 0 ? (
              <div className="notice">Your queue is empty. Play a song from Home, Search, or Local Files.</div>
            ) : (
              <div className="track-list">
                {queue.map((t, idx) =>
                  renderTrackRow(t, idx, queue, () => {
                    setQueue((prev) => prev.filter((_, i) => i !== idx));
                    if (idx < currentIndex) setCurrentIndex((i) => i - 1);
                  }),
                )}
              </div>
            )}
          </>
        )}

        {tab === 'lyrics' && (
          <>
            <div className="section-title">{currentTrack ? `Lyrics — ${currentTrack.title}` : 'Synced Lyrics'}</div>
            {!currentTrack && <div className="notice">Play a track to fetch synced lyrics from LRCLib.</div>}
            {lyricsLoading && <div className="notice">Loading lyrics from LRCLib…</div>}
            {!lyricsLoading && currentTrack && !lyrics && (
              <div className="notice">No lyrics found on LRCLib for this track.</div>
            )}
            {!lyricsLoading && lyrics && lyrics.synced.length > 0 && (
              <div className="lyrics-container">
                {lyrics.synced.map((line, i) => (
                  <div
                    key={`${line.timeSec}-${i}`}
                    className={`lyric-line ${i === activeLyricIndex ? 'active' : ''}`}
                    onClick={() => {
                      if (audioRef.current) audioRef.current.currentTime = line.timeSec;
                    }}
                  >
                    {line.text}
                  </div>
                ))}
              </div>
            )}
            {!lyricsLoading && lyrics && lyrics.synced.length === 0 && lyrics.plain && (
              <div className="lyrics-plain">{lyrics.plain}</div>
            )}
          </>
        )}

        {tab === 'local' && (
          <>
            <div className="section-title">Local Audio Files</div>
            <div
              className="dropzone"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleLocalFiles(e.dataTransfer.files);
              }}
            >
              <FolderOpen size={30} color="#a78bfa" />
              <h3>Drop FLAC, MP3, M4A, OGG, or WAV files here</h3>
              <p>Played directly inside your browser/desktop with zero uploads.</p>
              <label className="btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                Choose Files
                <input
                  type="file"
                  multiple
                  accept="audio/*,.flac,.mp3,.m4a,.aac,.ogg,.opus,.wav"
                  hidden
                  onChange={(e) => handleLocalFiles(e.target.files)}
                />
              </label>
            </div>
            <div className="track-list">{localTracks.map((t, idx) => renderTrackRow(t, idx, localTracks))}</div>
          </>
        )}

        {tab === 'settings' && (
          <>
            <div className="section-title">PureWave Settings</div>
            <div className="settings-card">
              <h3>Audio &amp; Catalog Sources</h3>
              <label className="toggle-row">
                <span>YouTube Music (InnerTube catalog → plays via FLAC / AAC)</span>
                <input type="checkbox" checked={enableYtMusic} onChange={(e) => setEnableYtMusic(e.target.checked)} />
              </label>
              <label className="toggle-row">
                <span>Monochrome (Lossless FLAC)</span>
                <input type="checkbox" checked={enableMonochrome} onChange={(e) => setEnableMonochrome(e.target.checked)} />
              </label>
              <label className="toggle-row">
                <span>JioSaavn (AAC up to 320 kbps)</span>
                <input type="checkbox" checked={enableJioSaavn} onChange={(e) => setEnableJioSaavn(e.target.checked)} />
              </label>
              <div className="toggle-row">
                <span>JioSaavn Quality</span>
                <select
                  className="server-input"
                  style={{ maxWidth: 140, flex: 'none' }}
                  value={jioSaavnKbps}
                  onChange={(e) => setJioSaavnKbps(Number(e.target.value) as 320 | 160 | 96)}
                >
                  <option value={320}>AAC 320 kbps</option>
                  <option value={160}>AAC 160 kbps</option>
                  <option value={96}>AAC 96 kbps</option>
                </select>
              </div>
            </div>

            <div className="settings-card">
              <h3>Monochrome Servers</h3>
              <p style={{ fontSize: 12.5, color: '#94a3b8', marginBottom: 8 }}>
                Custom servers are tried before the built-in Conductor v2 server (same behavior as Android Mochy/PureWave).
              </p>
              <div className="server-row">
                <input
                  className="server-input"
                  placeholder="https://your-monochrome-server.example"
                  value={newServerUrl}
                  onChange={(e) => setNewServerUrl(e.target.value)}
                />
                <select
                  className="server-input"
                  style={{ maxWidth: 130, flex: 'none' }}
                  value={newServerKind}
                  onChange={(e) => setNewServerKind(e.target.value as MonochromeKind)}
                >
                  <option value="conductor">Conductor</option>
                  <option value="streamer">Streamer</option>
                  <option value="relay">Relay</option>
                </select>
                <button className="btn-secondary" onClick={addCustomServer}>Add</button>
              </div>
              {servers.map((s) => (
                <div className="server-item" key={s.url}>
                  <span>
                    <strong>{s.name}</strong> <span style={{ color: '#94a3b8' }}>({s.kind})</span>
                  </span>
                  {s.builtIn ? (
                    <span className="badge monochrome">Built-in</span>
                  ) : (
                    <button className="icon-btn" onClick={() => removeCustomServer(s.url)}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {tab === 'legal' && <LegalView />}
      </main>

      <footer className="player-bar">
        <div className="now-playing">
          {currentTrack?.artworkUrl ? (
            <img src={currentTrack.artworkUrl} alt="" />
          ) : (
            <img src="./purewave-logo.svg" alt="PureWave" className="art-fallback" />
          )}
          <div className="track-meta">
            <div className="track-title">{currentTrack ? currentTrack.title : 'Nothing playing'}</div>
            <div className="track-sub">
              {currentTrack ? currentTrack.artist : 'Pick a track from Home, Search, or Playlists'}
            </div>
          </div>
          {currentTrack && (
            <>
              <span className={`badge ${currentTrack.resolvedFrom ?? currentTrack.source}`}>
                {currentTrack.qualityLabel}
              </span>
              <button
                className={`icon-btn ${likedIds.has(currentTrack.id) ? 'heart-active' : ''}`}
                onClick={() => toggleLike(currentTrack)}
              >
                <Heart size={16} fill={likedIds.has(currentTrack.id) ? 'currentColor' : 'none'} />
              </button>
            </>
          )}
        </div>

        <div className="controls-center">
          <div className="buttons">
            <button className="icon-btn" onClick={() => stepTrack(-1)} title="Previous">
              <SkipBack size={18} />
            </button>
            <button className="play-btn" onClick={togglePlayPause} title={isPlaying ? 'Pause' : 'Play'}>
              {isLoadingStream ? <Disc3 size={18} /> : isPlaying ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button className="icon-btn" onClick={() => stepTrack(1)} title="Next">
              <SkipForward size={18} />
            </button>
          </div>
          <div className="seek-row">
            <span>{fmtTime(currentTime)}</span>
            <input
              type="range"
              className="range"
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (audioRef.current) audioRef.current.currentTime = v;
                setCurrentTime(v);
              }}
            />
            <span>{fmtTime(duration)}</span>
          </div>
        </div>

        <div className="controls-right">
          <button
            className="icon-btn"
            title="Lyrics"
            onClick={() => setTab(tab === 'lyrics' ? 'home' : 'lyrics')}
          >
            <Mic2 size={18} />
          </button>
          <Volume2 size={18} color="#94a3b8" />
          <input
            type="range"
            className="range"
            style={{ maxWidth: 96 }}
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
        </div>
      </footer>

      {pickerTrack && (
        <div className="modal-backdrop" onClick={() => setPickerTrack(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>Add to Playlist</h3>
              <button className="icon-btn" onClick={() => setPickerTrack(null)}><X size={16} /></button>
            </div>
            <div className="card-sub">{pickerTrack.title} • {pickerTrack.artist}</div>
            <div className="modal-list">
              <button
                className="modal-item"
                onClick={() => {
                  toggleLike(pickerTrack);
                  setPickerTrack(null);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Heart size={15} color="#fb7185" /> Liked Songs
                </span>
                <span className="card-sub">{likedTracks.length}</span>
              </button>
              {playlists.map((pl) => (
                <button key={pl.id} className="modal-item" onClick={() => addTrackToPlaylist(pl.id, pickerTrack)}>
                  <span>{pl.name}</span>
                  <span className="card-sub">{pl.tracks.length} tracks</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
