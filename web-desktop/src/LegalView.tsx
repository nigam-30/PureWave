import { ShieldCheck, FileText, HeartHandshake, ExternalLink } from 'lucide-react';
import { openExternalUrl } from './platform';

export function LegalView() {
  return (
    <div style={{ maxWidth: 780 }}>
      <div className="section-title">About, Credits &amp; Legal</div>

      <div className="settings-card" style={{ maxWidth: '100%' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <HeartHandshake size={18} color="#a78bfa" /> Credits &amp; Open-Source Attribution
        </h3>
        <p style={{ fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.6, marginBottom: 10 }}>
          <strong>PureWave</strong> is a free, open-source music player licensed under{' '}
          <strong>GPL-3.0</strong>. It started life as a fork of{' '}
          <a
            href="https://github.com/realidkroo/mochy-music"
            target="_blank"
            rel="noreferrer"
            style={{ color: '#38bdf8' }}
            onClick={(e) => {
              e.preventDefault();
              void openExternalUrl('https://github.com/realidkroo/mochy-music');
            }}
          >
            Mochy Music <ExternalLink size={12} style={{ verticalAlign: 'middle' }} />
          </a>{' '}
          by <strong>realidkroo</strong>.
        </p>
        <ul style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.85, paddingLeft: 18 }}>
          <li>
            <strong style={{ color: '#f8fafc' }}>Mochy Music</strong> by <em>realidkroo</em> — primary upstream app &amp; backend architecture
          </li>
          <li>
            <strong style={{ color: '#f8fafc' }}>ViviMusic</strong> by <em>vivizzz007Z</em> &amp;{' '}
            <strong style={{ color: '#f8fafc' }}>Metrolist</strong> by <em>MetrolistGroup</em> — core Android foundation
          </li>
          <li>
            <strong style={{ color: '#f8fafc' }}>InnerTubeX</strong> — YouTube Music stream/catalog extraction
          </li>
          <li>
            <strong style={{ color: '#f8fafc' }}>Monochrome</strong> — lossless FLAC streaming ecosystem
          </li>
          <li>
            <strong style={{ color: '#f8fafc' }}>JioSaavn</strong> — high-quality AAC catalog
          </li>
          <li>
            <strong style={{ color: '#f8fafc' }}>LRCLib</strong>, SimpMusic, BetterLyrics, LyricsPlus &amp; lrc.red — lyrics ecosystem
          </li>
        </ul>
      </div>

      <div className="settings-card" style={{ maxWidth: '100%' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={18} color="#34d399" /> Privacy Policy
        </h3>
        <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.7 }}>
          <p style={{ marginBottom: 8 }}>
            <strong>100% Client-Side &amp; Zero Tracking:</strong> PureWave has no analytics, no telemetry,
            no ads, and does not collect or sell any personal data or passwords.
          </p>
          <p style={{ marginBottom: 8 }}>
            <strong>Local Storage Only:</strong> Your playlists, liked songs, listening history, and custom
            Monochrome servers are stored solely on your device. Local audio files never leave your computer.
          </p>
          <p>
            <strong>Direct Requests:</strong> Search, audio streams, and lyrics are fetched directly from
            YouTube Music, Monochrome, JioSaavn, or LRCLib based on the sources you enable in Settings.
            Each third-party service applies its own privacy policy.
          </p>
        </div>
      </div>

      <div className="settings-card" style={{ maxWidth: '100%' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <FileText size={18} color="#38bdf8" /> Terms of Use &amp; Community Engagement
        </h3>
        <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.7 }}>
          <p style={{ marginBottom: 8 }}>
            <strong>Free Forever (GPL-3.0):</strong> PureWave is open source with no paywalls, subscriptions,
            or locked features. Any redistribution or fork must retain GPL-3.0 and credit upstream authors.
          </p>
          <p style={{ marginBottom: 8 }}>
            <strong>Third-Party Services:</strong> PureWave does not host copyrighted media. You are
            responsible for complying with the terms of service and laws that apply to third-party sources
            you choose to access. Provided &ldquo;as is&rdquo; without warranty.
          </p>
          <p>
            <strong>Community &amp; Engagement:</strong> Keep feedback and bug reports respectful, include
            your app version and OS, and consider supporting upstream open-source creators who power PureWave.
          </p>
        </div>
      </div>
    </div>
  );
}
