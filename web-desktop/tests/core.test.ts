import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parsePlaylistsBackup,
  pickRecommendationSeed,
  recordTrackPlay,
  stripTransientUrl,
} from '../src/storage.ts';
import type { Track } from '../src/backends/types.ts';

const sampleYt: Track = {
  id: 'ytm:abc123',
  source: 'ytmusic',
  title: 'Night Drive',
  artist: 'Test Artist, Guest',
  qualityLabel: 'FLAC',
  artworkUrl: 'https://example.com/cover.jpg',
};

const sampleLocal: Track = {
  id: 'local:1:song.flac',
  source: 'local',
  title: 'Local Song',
  artist: 'Local File',
  qualityLabel: 'FLAC',
  streamUrl: 'blob:http://localhost/temp-uuid',
};

describe('storage utilities', () => {
  it('stripTransientUrl removes ephemeral blob streamUrl from local tracks only', () => {
    const cleaned = stripTransientUrl(sampleLocal);
    assert.equal(cleaned.streamUrl, undefined);
    assert.equal(cleaned.title, 'Local Song');
    assert.deepEqual(stripTransientUrl(sampleYt), sampleYt);
  });

  it('parsePlaylistsBackup parses valid backup, drops invalid sources and non-https art', () => {
    const raw = JSON.stringify({
      liked: [
        { ...sampleYt, artworkUrl: 'javascript:alert(1)' },
        { id: 'bad:1', source: 'unknown', title: 'Bad', artist: 'Nope', qualityLabel: 'MP3' },
      ],
      playlists: [
        {
          id: 'pl-1',
          name: 'Chill Mix',
          description: 'Evening',
          createdAt: 1000,
          tracks: [sampleLocal, sampleYt],
        },
      ],
    });

    const parsed = parsePlaylistsBackup(raw);
    assert.ok(parsed);
    assert.equal(parsed.liked.length, 1);
    assert.equal(parsed.liked[0].artworkUrl, undefined);
    assert.equal(parsed.playlists.length, 1);
    assert.equal(parsed.playlists[0].name, 'Chill Mix');
    assert.equal(parsed.playlists[0].tracks[0].streamUrl, undefined);
  });

  it('parsePlaylistsBackup returns null for malformed or empty JSON', () => {
    assert.equal(parsePlaylistsBackup('not-json'), null);
    assert.equal(parsePlaylistsBackup(JSON.stringify({ liked: [], playlists: [] })), null);
  });

  it('recordTrackPlay and pickRecommendationSeed skip local tracks and favor most played', () => {
    let stats = { songPlays: {}, artistPlays: {} };
    const other: Track = { ...sampleYt, id: 'ytm:other', title: 'Other', artist: 'Other Artist' };
    stats = recordTrackPlay(stats, sampleYt);
    stats = recordTrackPlay(stats, sampleYt);
    stats = recordTrackPlay(stats, other);

    const picked = pickRecommendationSeed(stats, [sampleLocal, other, sampleYt], [sampleYt]);
    assert.ok(picked);
    assert.equal(picked.id, sampleYt.id);
    assert.equal(pickRecommendationSeed(stats, [sampleLocal], []), null);
  });
});
