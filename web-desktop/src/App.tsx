import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Disc3,
  FolderOpen,
  Heart,
  Home,
  Link2,
  ListMusic,
  ListPlus,
  Mic2,
  Pause,
  Play,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Download,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  AUDIO_FX_PRESETS,
  AudioFxEngine,
  DEFAULT_AUDIO_FX,
  EQ_BANDS,
  STAGE_ROOMS,
  loadAudioFx,
  saveAudioFx,
  type AudioFxSettings,
  type SpatialMode,
  type StageRoom,
} from './audioFx';
import { fetchLyrics } from './backends/lrclib';
import {
  isAllowedServerUrl,
  loadMonochromeServers,
  saveCustomMonochromeServers,
} from './backends/monochrome';
import { fetchRelatedTracks, resolveTrackStream, searchAllSources } from './backends/router';
import type {
  LyricsResult,
  MonochromeKind,
  MonochromeServer,
  Track,
} from './backends/types';
import {
  detectLinkSource,
  fetchPlaylistFromLink,
  linkSourceLabel,
  parseImportCsv,
  resolveParsedImport,
  type ParsedPlaylistImport,
} from './importer';
import { LegalView } from './LegalView';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { exportJsonBackup, isNativeIos, openExternalUrl } from './platform';
import {
  loadAutoplay,
  loadLiked,
  loadListeningStats,
  loadPlaylists,
  loadRecent,
  parsePlaylistsBackup,
  pickRecommendationSeed,
  recordTrackPlay,
  saveAutoplay,
  saveLiked,
  saveListeningStats,
  savePlaylists,
  saveRecent,
  stripTransientUrl,
  type ListeningStats,
  type Playlist,
} from './storage';

type Tab = 'home' | 'search' | 'playlists' | 'queue' | 'lyrics' | 'audiofx' | 'local' | 'settings' | 'legal';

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
  const prefetchedStreamRef = useRef<{ trackId: string; resolved: Awaited<ReturnType<typeof resolveTrackStream>> } | null>(null);
  const fxEngineRef = useRef<AudioFxEngine | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const localUrlsRef = useRef<Set<string>>(new Set());
  const streamErrorCountRef = useRef<number>(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);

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
  const [stats, setStats] = useState<ListeningStats>(() => loadListeningStats());
  const [autoplayEnabled, setAutoplayEnabled] = useState<boolean>(() => loadAutoplay());
  const [pickedForYou, setPickedForYou] = useState<Track[]>([]);
  const [pickedSeedLabel, setPickedSeedLabel] = useState<string>('');
  const [pickedLoading, setPickedLoading] = useState(false);
  const [suggestedNext, setSuggestedNext] = useState<Track[]>([]);
  const [suggestedLoading, setSuggestedLoading] = useState(false);
  const [openPlaylistId, setOpenPlaylistId] = useState<string | null>(null); // 'liked' or playlist.id
  const [newPlName, setNewPlName] = useState('');
  const [newPlDesc, setNewPlDesc] = useState('');
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importLink, setImportLink] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<{ text: string; warnings: string[] } | null>(null);
  const importAbortRef = useRef<AbortController | null>(null);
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
  const [audioFx, setAudioFx] = useState<AudioFxSettings>(() => loadAudioFx());

  const currentTrack = currentIndex >= 0 ? queue[currentIndex] : null;
  const likedIds = useMemo(() => new Set(likedTracks.map((t) => t.id)), [likedTracks]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast((cur) => (cur === msg ? null : cur));
    }, 2400);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      localUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      localUrlsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!savePlaylists(playlists)) {
      showToast('Storage full — could not save playlists.');
    }
  }, [playlists]);

  useEffect(() => {
    if (!saveLiked(likedTracks)) {
      showToast('Storage full — could not save liked songs.');
    }
  }, [likedTracks]);

  useKeyboardShortcuts({
    audioRef,
    searchInputRef,
    currentTrack,
    queueLength: queue.length,
    isIos: isNativeIos(),
    onTogglePlayPause: togglePlayPause,
    onStepTrack: (delta) => {
      void stepTrack(delta);
    },
    onOpenSearch: () => setTab('search'),
    onSetVolume: setVolume,
  });

  useEffect(() => {
    saveRecent(recentTracks);
  }, [recentTracks]);

  useEffect(() => {
    // On iOS, audio.volume is read-only (controlled by hardware buttons).
    if (audioRef.current && !isNativeIos()) audioRef.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    saveListeningStats(stats);
  }, [stats]);

  useEffect(() => {
    saveAutoplay(autoplayEnabled);
  }, [autoplayEnabled]);

  const recommendationSeed = useMemo(
    () => pickRecommendationSeed(stats, recentTracks, likedTracks),
    [stats, recentTracks, likedTracks],
  );

  // Personalized "Picked For You" shelf on Home based on listening stats / likes / recents
  useEffect(() => {
    if (!recommendationSeed) {
      setPickedForYou([]);
      setPickedSeedLabel('');
      return;
    }
    let cancelled = false;
    setPickedLoading(true);
    setPickedSeedLabel(recommendationSeed.title);
    const exclude = new Set(recentTracks.slice(0, 6).map((t) => t.id));
    fetchRelatedTracks(recommendationSeed, exclude, 12)
      .then((tracks) => {
        if (!cancelled) setPickedForYou(tracks);
      })
      .catch(() => {
        if (!cancelled) setPickedForYou([]);
      })
      .finally(() => {
        if (!cancelled) setPickedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [recommendationSeed?.id]);

  // Dynamic "Suggested Next" songs for the Queue based on the currently playing track
  useEffect(() => {
    if (!currentTrack || currentTrack.source === 'local') {
      setSuggestedNext([]);
      return;
    }
    let cancelled = false;
    setSuggestedLoading(true);
    const exclude = new Set(queue.map((t) => t.id));
    fetchRelatedTracks(currentTrack, exclude, 12)
      .then((tracks) => {
        if (!cancelled) setSuggestedNext(tracks);
      })
      .catch(() => {
        if (!cancelled) setSuggestedNext([]);
      })
      .finally(() => {
        if (!cancelled) setSuggestedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id]);

  useEffect(() => {
    saveAudioFx(audioFx);
    if (audioFx.enabled && audioRef.current) {
      if (!fxEngineRef.current) fxEngineRef.current = new AudioFxEngine();
      fxEngineRef.current.attach(audioRef.current);
      fxEngineRef.current.resume();
    }
    fxEngineRef.current?.apply(audioFx);
  }, [audioFx]);

  useEffect(() => {
    return () => {
      fxEngineRef.current?.dispose();
      fxEngineRef.current = null;
    };
  }, []);

  // Wire up Media Session API for lock screen, Control Center, Dynamic Island, and AirPods controls.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!currentTrack) {
      ms.metadata = null;
      return;
    }
    try {
      ms.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'PureWave',
        artwork: currentTrack.artworkUrl
          ? [
              { src: currentTrack.artworkUrl, sizes: '512x512', type: 'image/jpeg' },
              { src: currentTrack.artworkUrl, sizes: '256x256', type: 'image/jpeg' },
            ]
          : [{ src: './icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    } catch {
      // Ignore MediaMetadata errors on older browsers
    }
    try {
      ms.setActionHandler('play', () => {
        audioRef.current?.play().catch(() => {});
      });
      ms.setActionHandler('pause', () => {
        audioRef.current?.pause();
      });
      ms.setActionHandler('previoustrack', () => stepTrack(-1));
      ms.setActionHandler('nexttrack', () => stepTrack(1));
      ms.setActionHandler('seekto', (details) => {
        if (audioRef.current && typeof details.seekTime === 'number') {
          audioRef.current.currentTime = details.seekTime;
          setCurrentTime(details.seekTime);
        }
      });
    } catch {
      // Some platforms do not implement all action handlers
    }
  }, [currentTrack?.id, currentTrack?.artworkUrl, queue, currentIndex]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      if (duration > 0 && Number.isFinite(duration) && Number.isFinite(currentTime)) {
        navigator.mediaSession.setPositionState?.({
          duration,
          playbackRate: 1,
          position: Math.min(Math.max(0, currentTime), duration),
        });
      }
    } catch {
      // Ignore position state errors on unsupported WebViews
    }
  }, [isPlaying, duration, currentTime]);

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
      const cached = prefetchedStreamRef.current;
      const resolved =
        cached && cached.trackId === track.id
          ? cached.resolved
          : await resolveTrackStream(track, servers, jioSaavnKbps);
      prefetchedStreamRef.current = null;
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
      setStats((prev) => recordTrackPlay(prev, updatedTrack));
      audioRef.current.src = resolved.url;
      await audioRef.current.play();
      setIsPlaying(true);

      // Pre-resolve next track URL so iOS background auto-advance avoids long async delays.
      if (list.length > 1) {
        const nextTrack = list[(index + 1) % list.length];
        if (nextTrack && nextTrack.id !== track.id) {
          resolveTrackStream(nextTrack, servers, jioSaavnKbps)
            .then((nextResolved) => {
              prefetchedStreamRef.current = { trackId: nextTrack.id, resolved: nextResolved };
            })
            .catch(() => {});
        }
      }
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

  async function exportPlaylistsBackup() {
    try {
      const data = JSON.stringify(
        { app: 'PureWave', exportedAt: new Date().toISOString(), liked: likedTracks, playlists },
        null,
        2,
      );
      await exportJsonBackup('purewave-playlists-backup.json', data);
      showToast('Playlists backup exported');
    } catch (err) {
      showToast(err instanceof Error ? `Export failed: ${err.message}` : 'Export failed');
    }
  }

  async function runResolvedImport(parsed: ParsedPlaylistImport, controller: AbortController) {
    const totalRaw =
      parsed.liked.length + Object.values(parsed.playlists).reduce((sum, list) => sum + list.length, 0);
    if (totalRaw === 0) {
      throw new Error('No importable songs were found.');
    }

    setImportProgress({ done: 0, total: totalRaw });
    setImportStatus(`Matching ${totalRaw} song(s) from ${parsed.sourceLabel}…`);

    const resolved = await resolveParsedImport(
      parsed,
      (done, total, currentTitle) => {
        setImportProgress({ done, total });
        setImportStatus(`Matched ${done}/${total} — ${currentTitle}`);
      },
      controller.signal,
    );

    if (resolved.liked.length > 0) {
      setLikedTracks((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...resolved.liked.filter((t) => !seen.has(t.id))];
      });
    }

    if (resolved.playlists.length > 0) {
      const now = Date.now();
      setPlaylists((prev) => [
        ...resolved.playlists.map((pl, idx) => ({
          id: `pl-import-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          name: pl.name,
          description: pl.description,
          createdAt: now + idx,
          tracks: pl.tracks,
        })),
        ...prev,
      ]);
    }

    const cancelledNote = controller.signal.aborted ? ' (stopped early)' : '';
    const unmatchedNote = resolved.unmatchedCount > 0 ? ` • ${resolved.unmatchedCount} unmatched` : '';
    const summaryText = `Imported ${resolved.matchedCount}/${resolved.totalCount} song(s) into ${resolved.playlists.length} playlist(s)${resolved.liked.length > 0 ? ` and ${resolved.liked.length} liked` : ''}${unmatchedNote}${cancelledNote}.`;
    setImportSummary({ text: summaryText, warnings: resolved.warnings });
    showToast(`Imported ${resolved.matchedCount} song(s) from ${parsed.sourceLabel}`);
  }

  async function handleImportFromLink(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const raw = importLink.trim();
    if (!raw || importBusy) return;
    const controller = new AbortController();
    importAbortRef.current = controller;
    setImportBusy(true);
    setImportError(null);
    setImportSummary(null);
    setImportProgress(null);
    setImportStatus('Fetching playlist metadata…');
    try {
      const parsed = await fetchPlaylistFromLink(raw, controller.signal);
      if (controller.signal.aborted) return;
      await runResolvedImport(parsed, controller);
    } catch (err) {
      if (!controller.signal.aborted) {
        setImportError(err instanceof Error ? err.message : 'Could not import playlist from link.');
      }
    } finally {
      setImportBusy(false);
      setImportStatus('');
      importAbortRef.current = null;
    }
  }

  async function handleImportCsvFile(files: FileList | null) {
    const file = files?.[0];
    if (!file || importBusy) return;
    const controller = new AbortController();
    importAbortRef.current = controller;
    setImportBusy(true);
    setImportError(null);
    setImportSummary(null);
    setImportProgress(null);
    setImportStatus(`Reading ${file.name}…`);
    try {
      const text = await file.text();
      const fallbackName = file.name.replace(/\.csv$/i, '').trim() || 'Imported Playlist';
      const parsed = parseImportCsv(text, fallbackName);
      await runResolvedImport(parsed, controller);
    } catch (err) {
      if (!controller.signal.aborted) {
        setImportError(err instanceof Error ? err.message : 'Could not read CSV file.');
      }
    } finally {
      setImportBusy(false);
      setImportStatus('');
      importAbortRef.current = null;
    }
  }

  function closeImportModal() {
    if (importBusy) return;
    setImportModalOpen(false);
    setImportError(null);
    setImportSummary(null);
    setImportProgress(null);
    setImportStatus('');
  }

  async function handleImportBackup(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parsePlaylistsBackup(text);
      if (!parsed) {
        showToast('Invalid or empty backup JSON file.');
        return;
      }
      if (parsed.liked.length > 0) {
        setLikedTracks((prev) => {
          const seen = new Set(prev.map((t) => t.id));
          return [...prev, ...parsed.liked.filter((t) => !seen.has(t.id))];
        });
      }
      if (parsed.playlists.length > 0) {
        setPlaylists((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...parsed.playlists.filter((p) => !seen.has(p.id))];
        });
      }
      showToast(`Imported ${parsed.playlists.length} playlist(s) & ${parsed.liked.length} liked track(s)`);
    } catch {
      showToast('Could not read backup file.');
    }
  }
  function togglePlayPause() {
    if (!audioRef.current || !currentTrack) return;
    if (audioRef.current.paused) audioRef.current.play().catch(() => {});
    else audioRef.current.pause();
  }

  async function stepTrack(delta: number) {
    if (queue.length === 0) return;
    if (delta > 0 && currentIndex >= queue.length - 1 && autoplayEnabled && currentTrack) {
      let nextTrack = suggestedNext.find((t) => !queue.some((q) => q.id === t.id));
      if (!nextTrack && currentTrack.source !== 'local') {
        const fresh = await fetchRelatedTracks(currentTrack, new Set(queue.map((q) => q.id)), 8).catch(() => []);
        if (fresh.length > 0) {
          nextTrack = fresh[0];
          setSuggestedNext(fresh.slice(1));
        }
      } else if (nextTrack) {
        const chosenId = nextTrack.id;
        setSuggestedNext((prev) => prev.filter((t) => t.id !== chosenId));
      }
      if (nextTrack) {
        const nextQueue = [...queue, nextTrack];
        await playTrackAt(nextQueue, nextQueue.length - 1);
        return;
      }
    }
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
      const objectUrl = URL.createObjectURL(file);
      localUrlsRef.current.add(objectUrl);
      added.push({
        id: `local:${Date.now()}:${file.name}`,
        source: 'local',
        title: parts.length > 1 ? parts.slice(1).join(' - ') : cleanName,
        artist: parts.length > 1 ? parts[0] : 'Local File',
        qualityLabel: ext,
        streamUrl: objectUrl,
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
        playsInline
        preload="auto"
        crossOrigin="anonymous"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onPlay={() => {
          streamErrorCountRef.current = 0;
          setIsPlaying(true);
          fxEngineRef.current?.resume();
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => stepTrack(1)}
        onError={() => {
          if (!currentTrack) return;
          streamErrorCountRef.current += 1;
          setIsPlaying(false);
          setIsLoadingStream(false);
          if (streamErrorCountRef.current <= 3 && queue.length > 1) {
            showToast(`Stream failed for "${currentTrack.title}" — skipping to next…`);
            void stepTrack(1);
          } else {
            const msg = `Could not play "${currentTrack.title}". Try another source or search again.`;
            setPlaybackError(msg);
            showToast(msg);
          }
        }}
      />

      <header className="mobile-header">
        <div className="brand">
          <img src="./purewave-logo.svg" alt="PureWave logo" />
          <div className="brand-title">PureWave</div>
        </div>
        <button
          className="icon-btn"
          title="About & Legal"
          onClick={() => setTab('legal')}
        >
          <ShieldCheck size={19} />
        </button>
      </header>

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
          <button className={`nav-btn ${tab === 'audiofx' ? 'active' : ''}`} onClick={() => setTab('audiofx')}>
            <SlidersHorizontal size={18} /> Audio FX {audioFx.enabled ? '• On' : ''}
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
          <a
            href="https://github.com/realidkroo/mochy-music"
            target="_blank"
            rel="noreferrer"
            onClick={(e) => {
              e.preventDefault();
              void openExternalUrl('https://github.com/realidkroo/mochy-music');
            }}
          >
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

            <div style={{ marginBottom: 24 }}>
              <div className="playlist-header" style={{ marginBottom: 12 }}>
                <div className="section-title" style={{ marginBottom: 0 }}>Your Playlists</div>
                <button
                  className="btn-secondary"
                  style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                  onClick={() => {
                    setOpenPlaylistId(null);
                    setTab('playlists');
                  }}
                >
                  See all
                </button>
              </div>
              <div className="playlist-grid">
                <div
                  className="playlist-card liked"
                  onClick={() => {
                    setOpenPlaylistId('liked');
                    setTab('playlists');
                  }}
                >
                  <div className="playlist-cover"><Heart size={22} color="#fb7185" fill="#fb7185" /></div>
                  <div className="card-title">Liked Songs</div>
                  <div className="card-sub">{likedTracks.length} saved tracks</div>
                </div>

                {playlists.slice(0, 7).map((pl) => (
                  <div
                    key={pl.id}
                    className="playlist-card"
                    onClick={() => {
                      setOpenPlaylistId(pl.id);
                      setTab('playlists');
                    }}
                  >
                    <div className="playlist-cover"><ListMusic size={22} color="#a78bfa" /></div>
                    <div className="card-title">{pl.name}</div>
                    <div className="card-sub" style={{ color: '#bae6fd' }}>{pl.tracks.length} tracks</div>
                  </div>
                ))}
              </div>
            </div>

            {pickedSeedLabel && (pickedLoading || pickedForYou.length > 0) && (
              <div style={{ marginBottom: 24 }}>
                <div className="section-title">Picked For You — Because you played {pickedSeedLabel}</div>
                {pickedLoading ? (
                  <div className="notice">Finding similar tracks based on your listening…</div>
                ) : (
                  <div className="card-grid">
                    {pickedForYou.slice(0, 8).map((track, idx) => {
                      const liked = likedIds.has(track.id);
                      return (
                        <div key={track.id} className="music-card" onClick={() => void playTrackAt(pickedForYou, idx)}>
                          <div className="card-art-wrap">
                            {track.artworkUrl ? <img src={track.artworkUrl} alt="" /> : <Disc3 size={34} />}
                            <button
                              className="card-play-fab"
                              onClick={(e) => {
                                e.stopPropagation();
                                void playTrackAt(pickedForYou, idx);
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
                                title="Add to queue"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  addToQueue(track);
                                }}
                              >
                                <Plus size={15} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {recentTracks.length > 0 && (
              <div style={{ marginBottom: 24 }}>
                <div className="section-title">Jump Back In</div>
                <div className="track-list">
                  {recentTracks.slice(0, 5).map((t, idx) => renderTrackRow(t, idx, recentTracks))}
                </div>
              </div>
            )}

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
                  ref={searchInputRef}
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
            <div className="mobile-subnav">
              <button className="mood-chip active" onClick={() => setTab('playlists')}>
                Playlists ({playlists.length + 1})
              </button>
              <button className="mood-chip" onClick={() => setTab('local')}>
                Local Files ({localTracks.length})
              </button>
              <button className="mood-chip" onClick={() => setTab('queue')}>
                Queue ({queue.length})
              </button>
            </div>
            <div className="playlist-header">
              <div className="section-title" style={{ marginBottom: 0 }}>Your Playlists</div>
              <div className="playlist-actions">
                <button
                  className="btn-primary"
                  onClick={() => {
                    setImportError(null);
                    setImportSummary(null);
                    setImportModalOpen(true);
                  }}
                  style={{ height: 34, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <Link2 size={14} /> Import Playlist
                </button>
                <label className="btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Upload size={14} /> Import JSON
                  <input
                    type="file"
                    accept="application/json,.json"
                    hidden
                    onChange={(e) => {
                      void handleImportBackup(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button className="btn-secondary" onClick={() => void exportPlaylistsBackup()} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Download size={14} /> Export JSON
                </button>
              </div>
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
                  <>
                    <button
                      className="btn-primary"
                      style={{ height: 36, padding: '0 16px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      onClick={() => void playTrackAt(openedPlaylist.tracks, 0)}
                    >
                      <Play size={14} fill="currentColor" /> Play All
                    </button>
                    <button
                      className="btn-secondary"
                      style={{ height: 36, padding: '0 16px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      onClick={() => {
                        const shuffled = [...openedPlaylist.tracks];
                        for (let i = shuffled.length - 1; i > 0; i--) {
                          const j = Math.floor(Math.random() * (i + 1));
                          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
                        }
                        void playTrackAt(shuffled, 0);
                      }}
                    >
                      <Shuffle size={14} /> Shuffle
                    </button>
                  </>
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
            <div className="mobile-subnav">
              <button className="mood-chip" onClick={() => { setTab('playlists'); setOpenPlaylistId(null); }}>
                Playlists ({playlists.length + 1})
              </button>
              <button className="mood-chip" onClick={() => setTab('local')}>
                Local Files ({localTracks.length})
              </button>
              <button className="mood-chip active" onClick={() => setTab('queue')}>
                Queue ({queue.length})
              </button>
            </div>
            <div className="playlist-header" style={{ marginBottom: 14 }}>
              <div className="section-title" style={{ marginBottom: 0 }}>Playback Queue</div>
              <label className="toggle-row" style={{ gap: 8, padding: 0 }}>
                <span>Autoplay Radio (similar songs)</span>
                <input
                  type="checkbox"
                  checked={autoplayEnabled}
                  onChange={(e) => setAutoplayEnabled(e.target.checked)}
                />
              </label>
            </div>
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

            {currentTrack && currentTrack.source !== 'local' && (
              <div style={{ marginTop: 26 }}>
                <div className="section-title" style={{ fontSize: 17 }}>
                  Suggested Next — based on {currentTrack.title}
                </div>
                {suggestedLoading ? (
                  <div className="notice">Finding similar tracks for your queue…</div>
                ) : suggestedNext.length === 0 ? (
                  <div className="notice">No suggestions found right now for this track.</div>
                ) : (
                  <div className="track-list">
                    {suggestedNext.map((t) => (
                      <div
                        key={t.id}
                        className="track-row"
                        onClick={() => {
                          const nextQueue = [...queue, t];
                          setSuggestedNext((prev) => prev.filter((item) => item.id !== t.id));
                          void playTrackAt(nextQueue, nextQueue.length - 1);
                        }}
                      >
                        {t.artworkUrl ? (
                          <img className="track-art" src={t.artworkUrl} alt="" />
                        ) : (
                          <div className="track-art"><Disc3 size={18} /></div>
                        )}
                        <div className="track-meta">
                          <div className="track-title">{t.title}</div>
                          <div className="track-sub">{t.artist}{t.album ? ` • ${t.album}` : ''}</div>
                        </div>
                        <span className={`badge ${t.source}`}>{t.qualityLabel}</span>
                        <span className="duration">{fmtTime(t.durationSec)}</span>
                        <button
                          className="icon-btn"
                          title="Add to queue"
                          onClick={(e) => {
                            e.stopPropagation();
                            addToQueue(t);
                            setSuggestedNext((prev) => prev.filter((item) => item.id !== t.id));
                          }}
                        >
                          <Plus size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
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

        {tab === 'audiofx' && (
          <>
            <div className="fx-header">
              <div>
                <div className="section-title" style={{ marginBottom: 4 }}>Audio FX &amp; Presets</div>
                <div style={{ fontSize: 12.5, color: '#94a3b8' }}>
                  Real-time Web Audio DSP — EQ, 8D, Reverb, Normalization, Spatial &amp; Mixer.
                </div>
              </div>
              <div style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <button
                  className="btn-secondary"
                  onClick={() => {
                    setAudioFx({ ...DEFAULT_AUDIO_FX, enabled: audioFx.enabled, eqGains: [0, 0, 0, 0, 0] });
                    showToast('Audio FX reset to Flat');
                  }}
                >
                  Reset
                </button>
                <button
                  className={audioFx.enabled ? 'btn-primary' : 'btn-secondary'}
                  style={{ height: 36, padding: '0 16px' }}
                  onClick={() => setAudioFx((prev) => ({ ...prev, enabled: !prev.enabled }))}
                >
                  {audioFx.enabled ? 'FX Enabled' : 'Enable FX'}
                </button>
              </div>
            </div>

            <div className="fx-preset-grid">
              {AUDIO_FX_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  className={`fx-preset-btn ${audioFx.presetId === preset.id ? 'active' : ''}`}
                  onClick={() => {
                    setAudioFx({
                      ...preset.settings,
                      eqGains: [...preset.settings.eqGains] as AudioFxSettings['eqGains'],
                      enabled: true,
                      presetId: preset.id,
                    });
                    showToast(`Preset: ${preset.name}`);
                  }}
                >
                  <div className="fx-preset-name">{preset.name}</div>
                  <div className="fx-preset-desc">{preset.description}</div>
                </button>
              ))}
            </div>

            <div className="fx-grid">
              <div className="fx-card" style={{ gridColumn: '1 / -1' }}>
                <h3>5-Band Equalizer</h3>
                <div className="fx-eq-row">
                  {EQ_BANDS.map((band, idx) => (
                    <div className="fx-eq-band" key={band.label}>
                      <strong style={{ color: '#f8fafc', fontVariantNumeric: 'tabular-nums' }}>
                        {audioFx.eqGains[idx] > 0 ? `+${audioFx.eqGains[idx]}` : audioFx.eqGains[idx]} dB
                      </strong>
                      <input
                        className="fx-range"
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={audioFx.eqGains[idx]}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setAudioFx((prev) => {
                            const next = [...prev.eqGains] as AudioFxSettings['eqGains'];
                            next[idx] = val;
                            return { ...prev, presetId: 'custom', eqGains: next };
                          });
                        }}
                      />
                      <span>{band.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="fx-card">
                <h3>Loudness &amp; Normalization</h3>
                <label className="toggle-row">
                  <span>Audio Normalization (compressor)</span>
                  <input
                    type="checkbox"
                    checked={audioFx.normalizeEnabled}
                    onChange={(e) =>
                      setAudioFx((prev) => ({ ...prev, presetId: 'custom', normalizeEnabled: e.target.checked }))
                    }
                  />
                </label>
                <div className="fx-slider-row">
                  <div className="fx-slider-label">
                    <span>Loudness Boost</span>
                    <strong>+{audioFx.loudnessDb.toFixed(1)} dB</strong>
                  </div>
                  <input
                    className="fx-range"
                    type="range"
                    min={0}
                    max={8}
                    step={0.5}
                    value={audioFx.loudnessDb}
                    onChange={(e) =>
                      setAudioFx((prev) => ({ ...prev, presetId: 'custom', loudnessDb: Number(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="fx-card">
                <h3>Spatial Audio / Virtual Surround</h3>
                <div className="toggle-row">
                  <span>Mode</span>
                  <select
                    className="server-input"
                    style={{ maxWidth: 180, flex: 'none' }}
                    value={audioFx.spatialMode}
                    onChange={(e) =>
                      setAudioFx((prev) => ({
                        ...prev,
                        presetId: 'custom',
                        spatialMode: e.target.value as SpatialMode,
                      }))
                    }
                  >
                    <option value="off">Off</option>
                    <option value="crossfeed">Headphone Crossfeed</option>
                    <option value="surround">Virtual Surround</option>
                  </select>
                </div>
                <div className="fx-slider-row">
                  <div className="fx-slider-label">
                    <span>Intensity</span>
                    <strong>{Math.round(audioFx.spatialAmount * 100)}%</strong>
                  </div>
                  <input
                    className="fx-range"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={audioFx.spatialAmount}
                    onChange={(e) =>
                      setAudioFx((prev) => ({ ...prev, presetId: 'custom', spatialAmount: Number(e.target.value) }))
                    }
                  />
                </div>
                <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                  Headphone DSP simulation — not licensed Dolby Atmos decoding.
                </div>
              </div>

              <div className="fx-card">
                <h3>Reverb</h3>
                <label className="toggle-row">
                  <span>Enable Reverb</span>
                  <input
                    type="checkbox"
                    checked={audioFx.reverbEnabled}
                    onChange={(e) =>
                      setAudioFx((prev) => ({ ...prev, presetId: 'custom', reverbEnabled: e.target.checked }))
                    }
                  />
                </label>
                <div className="fx-slider-row">
                  <div className="fx-slider-label">
                    <span>Mix</span>
                    <strong>{Math.round(audioFx.reverbMix * 100)}%</strong>
                  </div>
                  <input
                    className="fx-range"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={audioFx.reverbMix}
                    onChange={(e) =>
                      setAudioFx((prev) => ({ ...prev, presetId: 'custom', reverbMix: Number(e.target.value) }))
                    }
                  />
                </div>
                <div className="fx-slider-row">
                  <div className="fx-slider-label">
                    <span>Room Size / Decay</span>
                    <strong>{audioFx.reverbDecay.toFixed(1)} s</strong>
                  </div>
                  <input
                    className="fx-range"
                    type="range"
                    min={0.5}
                    max={4}
                    step={0.1}
                    value={audioFx.reverbDecay}
                    onChange={(e) =>
                      setAudioFx((prev) => ({ ...prev, presetId: 'custom', reverbDecay: Number(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="fx-card">
                <h3>8D Rotating Audio</h3>
                <label className="toggle-row">
                  <span>Enable 8D Orbit</span>
                  <input
                    type="checkbox"
                    checked={audioFx.eightDEnabled}
                    onChange={(e) =>
                      setAudioFx((prev) => ({ ...prev, presetId: 'custom', eightDEnabled: e.target.checked }))
                    }
                  />
                </label>
                <div className="fx-slider-row">
                  <div className="fx-slider-label">
                    <span>Rotation Speed</span>
                    <strong>{audioFx.eightDSpeedHz.toFixed(2)} Hz</strong>
                  </div>
                  <input
                    className="fx-range"
                    type="range"
                    min={0.05}
                    max={0.5}
                    step={0.01}
                    value={audioFx.eightDSpeedHz}
                    onChange={(e) =>
                      setAudioFx((prev) => ({ ...prev, presetId: 'custom', eightDSpeedHz: Number(e.target.value) }))
                    }
                  />
                </div>
                <div className="fx-slider-row">
                  <div className="fx-slider-label">
                    <span>Depth</span>
                    <strong>{Math.round(audioFx.eightDDepth * 100)}%</strong>
                  </div>
                  <input
                    className="fx-range"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={audioFx.eightDDepth}
                    onChange={(e) =>
                      setAudioFx((prev) => ({ ...prev, presetId: 'custom', eightDDepth: Number(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="fx-card" style={{ gridColumn: '1 / -1' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <h3 style={{ marginBottom: 0 }}>3D Stage &amp; Room Sim</h3>
                  <label className="toggle-row" style={{ gap: 8, padding: 0 }}>
                    <span>Enable 3D Stage</span>
                    <input
                      type="checkbox"
                      checked={audioFx.stageEnabled}
                      onChange={(e) =>
                        setAudioFx((prev) => ({ ...prev, presetId: 'custom', stageEnabled: e.target.checked }))
                      }
                    />
                  </label>
                </div>
                <div className="fx-stage-layout">
                  <div
                    className="fx-stage-pad"
                    title="Click to move your seat in front of the stage"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                      const angle = Math.round((nx - 0.5) * 180);
                      const dist = Number(ny.toFixed(2));
                      setAudioFx((prev) => ({
                        ...prev,
                        enabled: true,
                        stageEnabled: true,
                        presetId: 'custom',
                        stageAngle: angle,
                        stageDistance: dist,
                      }));
                    }}
                  >
                    <div className="fx-stage-bar">STAGE</div>
                    <div
                      className="fx-seat-dot"
                      style={{
                        left: `${((audioFx.stageAngle + 90) / 180) * 100}%`,
                        top: `${16 + audioFx.stageDistance * 76}%`,
                      }}
                    />
                    <div className="fx-stage-hint">Click anywhere to place your seat</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div className="toggle-row">
                      <span>Room Size</span>
                      <select
                        className="server-input"
                        style={{ maxWidth: 160, flex: 'none' }}
                        value={audioFx.stageRoom}
                        onChange={(e) =>
                          setAudioFx((prev) => ({
                            ...prev,
                            presetId: 'custom',
                            stageRoom: e.target.value as StageRoom,
                          }))
                        }
                      >
                        {STAGE_ROOMS.map((rm) => (
                          <option key={rm.id} value={rm.id}>{rm.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="fx-slider-row">
                      <div className="fx-slider-label">
                        <span>Seat Distance (Front ↔ Back)</span>
                        <strong>{Math.round(audioFx.stageDistance * 100)}%</strong>
                      </div>
                      <input
                        className="fx-range"
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={audioFx.stageDistance}
                        onChange={(e) =>
                          setAudioFx((prev) => ({ ...prev, presetId: 'custom', stageDistance: Number(e.target.value) }))
                        }
                      />
                    </div>
                    <div className="fx-slider-row">
                      <div className="fx-slider-label">
                        <span>Seat Angle (Left ↔ Right)</span>
                        <strong>
                          {audioFx.stageAngle === 0
                            ? 'Center'
                            : audioFx.stageAngle < 0
                              ? `${Math.abs(audioFx.stageAngle)}° Left`
                              : `${audioFx.stageAngle}° Right`}
                        </strong>
                      </div>
                      <input
                        className="fx-range"
                        type="range"
                        min={-90}
                        max={90}
                        step={5}
                        value={audioFx.stageAngle}
                        onChange={(e) =>
                          setAudioFx((prev) => ({ ...prev, presetId: 'custom', stageAngle: Number(e.target.value) }))
                        }
                      />
                    </div>
                    <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                      Uses HRTF 3D positioning + room acoustics for headphones.
                    </div>
                  </div>
                </div>
              </div>

              <div className="fx-card" style={{ gridColumn: '1 / -1' }}>
                <h3>Sound Mixer</h3>
                <div className="fx-grid" style={{ maxWidth: 'none' }}>
                  <div className="fx-slider-row">
                    <div className="fx-slider-label">
                      <span>Sub Bass Boost</span>
                      <strong>+{audioFx.subBassDb.toFixed(1)} dB</strong>
                    </div>
                    <input
                      className="fx-range"
                      type="range"
                      min={0}
                      max={12}
                      step={0.5}
                      value={audioFx.subBassDb}
                      onChange={(e) =>
                        setAudioFx((prev) => ({ ...prev, presetId: 'custom', subBassDb: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div className="fx-slider-row">
                    <div className="fx-slider-label">
                      <span>Stereo Width</span>
                      <strong>{Math.round(audioFx.stereoWidth * 100)}%</strong>
                    </div>
                    <input
                      className="fx-range"
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={audioFx.stereoWidth}
                      onChange={(e) =>
                        setAudioFx((prev) => ({ ...prev, presetId: 'custom', stereoWidth: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div className="fx-slider-row">
                    <div className="fx-slider-label">
                      <span>L / R Balance</span>
                      <strong>
                        {audioFx.balance === 0
                          ? 'Center'
                          : audioFx.balance < 0
                            ? `${Math.round(Math.abs(audioFx.balance) * 100)}% L`
                            : `${Math.round(audioFx.balance * 100)}% R`}
                      </strong>
                    </div>
                    <input
                      className="fx-range"
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={audioFx.balance}
                      onChange={(e) =>
                        setAudioFx((prev) => ({ ...prev, presetId: 'custom', balance: Number(e.target.value) }))
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'local' && (
          <>
            <div className="mobile-subnav">
              <button className="mood-chip" onClick={() => { setTab('playlists'); setOpenPlaylistId(null); }}>
                Playlists ({playlists.length + 1})
              </button>
              <button className="mood-chip active" onClick={() => setTab('local')}>
                Local Files ({localTracks.length})
              </button>
              <button className="mood-chip" onClick={() => setTab('queue')}>
                Queue ({queue.length})
              </button>
            </div>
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
              <h3>
                {isNativeIos()
                  ? 'Pick FLAC, MP3, M4A, AAC, or WAV files'
                  : 'Drop FLAC, MP3, M4A, OGG, or WAV files here'}
              </h3>
              <p>
                {isNativeIos()
                  ? 'Played locally from the Files app with zero uploads. Note: iOS does not reliably play .ogg Vorbis.'
                  : 'Played directly inside your browser/desktop with zero uploads.'}
              </p>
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
            <div className="settings-card mobile-only-credit">
              <h3>About &amp; Open-Source Credits</h3>
              <p style={{ fontSize: 12.5, color: '#94a3b8', lineHeight: 1.55, marginBottom: 10 }}>
                <strong>PureWave</strong> is free, GPL-3.0 open source, built as a fork of Mochy Music by realidkroo
                (with ViviMusic &amp; Metrolist foundations). Zero ads, zero tracking.
              </p>
              <button className="btn-secondary" onClick={() => setTab('legal')}>
                Open About, Credits &amp; Legal
              </button>
            </div>
          </>
        )}
        {tab === 'legal' && <LegalView />}
      </main>

      <footer
        className="player-bar"
        onClick={() => {
          if (window.matchMedia('(max-width: 820px)').matches && currentTrack) {
            setNowPlayingOpen(true);
          }
        }}
      >
        <div className="mini-progress-track">
          <div
            className="mini-progress-fill"
            style={{ width: `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%` }}
          />
        </div>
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
          <div className="buttons" onClick={(e) => e.stopPropagation()}>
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

      <nav className="mobile-bottom-nav" aria-label="Primary navigation">
        <button className={`mobile-tab-btn ${tab === 'home' ? 'active' : ''}`} onClick={() => setTab('home')}>
          <Home size={19} />
          <span>Home</span>
        </button>
        <button className={`mobile-tab-btn ${tab === 'search' ? 'active' : ''}`} onClick={() => setTab('search')}>
          <Search size={19} />
          <span>Search</span>
        </button>
        <button
          className={`mobile-tab-btn ${tab === 'playlists' || tab === 'local' || tab === 'queue' ? 'active' : ''}`}
          onClick={() => {
            setTab('playlists');
            setOpenPlaylistId(null);
          }}
        >
          <ListMusic size={19} />
          <span>Library</span>
        </button>
        <button
          className={`mobile-tab-btn ${tab === 'settings' || tab === 'legal' ? 'active' : ''}`}
          onClick={() => setTab('settings')}
        >
          <Settings size={19} />
          <span>Settings</span>
        </button>
      </nav>

      {nowPlayingOpen && currentTrack && (
        <div className="np-backdrop" role="dialog" aria-label="Now Playing">
          <div className="np-header">
            <button className="icon-btn" onClick={() => setNowPlayingOpen(false)} aria-label="Close">
              <ChevronDown size={24} />
            </button>
            <span className="np-label">Now Playing</span>
            <span className={`badge ${currentTrack.resolvedFrom ?? currentTrack.source}`}>
              {currentTrack.qualityLabel}
            </span>
          </div>

          <div className="np-art-wrap">
            {currentTrack.artworkUrl ? (
              <img src={currentTrack.artworkUrl} alt="" />
            ) : (
              <img src="./purewave-logo.svg" alt="PureWave" />
            )}
          </div>

          <div className="np-meta-row">
            <div style={{ minWidth: 0 }}>
              <div className="np-title">{currentTrack.title}</div>
              <div className="np-artist">{currentTrack.artist}</div>
            </div>
            <button
              className={`icon-btn ${likedIds.has(currentTrack.id) ? 'heart-active' : ''}`}
              onClick={() => toggleLike(currentTrack)}
              aria-label={likedIds.has(currentTrack.id) ? 'Unlike' : 'Like'}
            >
              <Heart size={22} fill={likedIds.has(currentTrack.id) ? 'currentColor' : 'none'} />
            </button>
          </div>

          <div className="seek-row" style={{ display: 'flex' }}>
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

          <div className="np-controls">
            <button className="icon-btn" onClick={() => stepTrack(-1)} aria-label="Previous">
              <SkipBack size={26} />
            </button>
            <button className="np-play-btn" onClick={togglePlayPause} aria-label={isPlaying ? 'Pause' : 'Play'}>
              {isLoadingStream ? <Disc3 size={26} /> : isPlaying ? <Pause size={26} /> : <Play size={26} />}
            </button>
            <button className="icon-btn" onClick={() => stepTrack(1)} aria-label="Next">
              <SkipForward size={26} />
            </button>
          </div>

          <div className="np-footer-actions">
            <button
              className="np-pill-btn"
              onClick={() => {
                setNowPlayingOpen(false);
                setTab('lyrics');
              }}
            >
              <Mic2 size={16} /> Lyrics
            </button>
            <button
              className="np-pill-btn"
              onClick={() => {
                setNowPlayingOpen(false);
                setTab('queue');
              }}
            >
              <ListPlus size={16} /> Queue ({queue.length})
            </button>
            <button
              className="np-pill-btn"
              onClick={() => {
                setPickerTrack(currentTrack);
              }}
            >
              <Plus size={16} /> Playlist
            </button>
          </div>
        </div>
      )}

      {importModalOpen && (
        <div className="modal-backdrop" onClick={closeImportModal}>
          <div className="modal-card" style={{ maxWidth: 480, gap: 12 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Link2 size={17} color="#38bdf8" /> Import Playlist
              </h3>
              <button className="icon-btn" onClick={closeImportModal} disabled={importBusy} aria-label="Close">
                <X size={16} />
              </button>
            </div>

            <div className="card-sub">
              Paste a public link from <strong>Spotify</strong>, <strong>Apple Music</strong>, <strong>Tidal</strong>,{' '}
              <strong>Deezer</strong>, or <strong>YouTube Music</strong> — or import a CSV from TuneMyMusic, Exportify,
              or Mochy Music.
            </div>

            <form onSubmit={(e) => void handleImportFromLink(e)} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                className="server-input"
                placeholder="https://open.spotify.com/playlist/… or music.apple.com/…"
                value={importLink}
                disabled={importBusy}
                onChange={(e) => setImportLink(e.target.value)}
                autoFocus
              />
              {importLink.trim() && detectLinkSource(importLink) && (
                <div className="card-sub" style={{ color: '#bae6fd' }}>
                  Detected: <strong>{linkSourceLabel(detectLinkSource(importLink)!)}</strong>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={importBusy || !importLink.trim()}
                  style={{ height: 36, padding: '0 16px', flex: 1 }}
                >
                  {importBusy ? 'Importing…' : 'Import from Link'}
                </button>
                <label
                  className="btn-secondary"
                  style={{
                    height: 36,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    opacity: importBusy ? 0.55 : 1,
                    pointerEvents: importBusy ? 'none' : 'auto',
                  }}
                >
                  <Upload size={14} /> Import CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    hidden
                    disabled={importBusy}
                    onChange={(e) => {
                      void handleImportCsvFile(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </form>

            {importBusy && (
              <div className="notice" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 13 }}>{importStatus || 'Working…'}</div>
                {importProgress && importProgress.total > 0 && (
                  <div
                    style={{
                      width: '100%',
                      height: 6,
                      borderRadius: 99,
                      background: 'rgba(255,255,255,0.12)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(100, Math.round((importProgress.done / importProgress.total) * 100))}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, #38bdf8, #a78bfa)',
                        transition: 'width 180ms ease',
                      }}
                    />
                  </div>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ alignSelf: 'flex-start', height: 30, fontSize: 12 }}
                  onClick={() => importAbortRef.current?.abort()}
                >
                  Stop Import
                </button>
              </div>
            )}

            {importError && <div className="notice error">{importError}</div>}

            {importSummary && (
              <div className="notice" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div>{importSummary.text}</div>
                {importSummary.warnings.map((w, i) => (
                  <div key={i} className="card-sub" style={{ color: '#fde68a' }}>
                    {w}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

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
