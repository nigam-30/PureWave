import { useEffect, useRef, type RefObject } from 'react';
import type { Track } from '../backends/types';

export interface KeyboardShortcutOptions {
  audioRef: RefObject<HTMLAudioElement | null>;
  searchInputRef: RefObject<HTMLInputElement | null>;
  currentTrack: Track | null;
  queueLength: number;
  isIos: boolean;
  onTogglePlayPause: () => void;
  onStepTrack: (delta: number) => void;
  onOpenSearch: () => void;
  onSetVolume: (updater: (current: number) => number) => void;
}

const ALLOWED_MEDIA_ACTIONS = new Set(['toggle', 'next', 'prev']);

/**
 * Handles desktop keyboard shortcuts and global media keys forwarded from Electron's main process.
 * Ignored whenever the user is typing inside an input/textarea/select/contentEditable element.
 */
export function useKeyboardShortcuts({
  audioRef,
  searchInputRef,
  currentTrack,
  queueLength,
  isIos,
  onTogglePlayPause,
  onStepTrack,
  onOpenSearch,
  onSetVolume,
}: KeyboardShortcutOptions): void {
  const lastVolumeRef = useRef<number>(0.9);
  const handlersRef = useRef({
    currentTrack,
    queueLength,
    isIos,
    onTogglePlayPause,
    onStepTrack,
    onOpenSearch,
    onSetVolume,
  });

  handlersRef.current = {
    currentTrack,
    queueLength,
    isIos,
    onTogglePlayPause,
    onStepTrack,
    onOpenSearch,
    onSetVolume,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target != null &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        handlersRef.current.onOpenSearch();
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
        return;
      }

      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      const audio = audioRef.current;
      const h = handlersRef.current;

      switch (e.code) {
        case 'Space':
          if (h.currentTrack) {
            e.preventDefault();
            h.onTogglePlayPause();
          }
          break;
        case 'ArrowRight':
          if (audio && h.currentTrack && Number.isFinite(audio.duration)) {
            e.preventDefault();
            audio.currentTime = Math.min(audio.duration, audio.currentTime + (e.shiftKey ? 15 : 5));
          }
          break;
        case 'ArrowLeft':
          if (audio && h.currentTrack) {
            e.preventDefault();
            audio.currentTime = Math.max(0, audio.currentTime - (e.shiftKey ? 15 : 5));
          }
          break;
        case 'ArrowUp':
          if (!h.isIos) {
            e.preventDefault();
            h.onSetVolume((v) => Math.min(1, Math.round((v + 0.05) * 100) / 100));
          }
          break;
        case 'ArrowDown':
          if (!h.isIos) {
            e.preventDefault();
            h.onSetVolume((v) => Math.max(0, Math.round((v - 0.05) * 100) / 100));
          }
          break;
        case 'KeyM':
          if (!h.isIos) {
            h.onSetVolume((v) => {
              if (v > 0) {
                lastVolumeRef.current = v;
                return 0;
              }
              return lastVolumeRef.current || 0.9;
            });
          }
          break;
        case 'KeyN':
          if (h.queueLength > 0) h.onStepTrack(1);
          break;
        case 'KeyP':
          if (h.queueLength > 0) h.onStepTrack(-1);
          break;
      }
    };

    const onMediaKey = (e: Event) => {
      const action = (e as CustomEvent<string>).detail;
      if (!ALLOWED_MEDIA_ACTIONS.has(action)) return;
      const h = handlersRef.current;
      if (action === 'toggle' && h.currentTrack) h.onTogglePlayPause();
      else if (action === 'next' && h.queueLength > 0) h.onStepTrack(1);
      else if (action === 'prev' && h.queueLength > 0) h.onStepTrack(-1);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('purewave-media-key', onMediaKey);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('purewave-media-key', onMediaKey);
    };
  }, [audioRef, searchInputRef]);
}
