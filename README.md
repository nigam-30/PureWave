<div align="center">
  <img src="assets/purewave-logo.svg" width="132" height="132" alt="PureWave Vinyl Wave Logo" />
  <h1>PureWave</h1>
  <p><strong>A modern, free, open-source Hi-Fi music player for Android, Windows Desktop &amp; Web.</strong></p>
  <p>100% client-side • No ads • No paywalls • No tracking • GPL-3.0</p>

  <p>
    <a href="https://github.com/nigam-30/PureWave/releases/latest"><img src="https://img.shields.io/github/v/release/nigam-30/PureWave?style=for-the-badge&label=Latest%20Release&color=a78bfa" alt="Latest Release" /></a>
    <a href="https://github.com/nigam-30/PureWave/actions"><img src="https://img.shields.io/github/actions/workflow/status/nigam-30/PureWave/purewave-android.yml?style=for-the-badge&logo=android&label=Android%20APK&color=38bdf8" alt="Android Build Status" /></a>
    <a href="https://github.com/nigam-30/PureWave/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-a78bfa?style=for-the-badge" alt="GPL-3.0 License" /></a>
    <img src="https://img.shields.io/badge/Platform-Android%208%2B%20%7C%20Windows%20%7C%20Web-0f172a?style=for-the-badge" alt="Platforms" />
  </p>

  <p>
    <sub>Forked from <a href="https://github.com/realidkroo/mochy-music"><strong>Mochy Music</strong></a> by <strong>realidkroo</strong> • Built upon <strong>ViviMusic</strong> &amp; <strong>Metrolist</strong></sub>
  </p>
</div>

---

## Why PureWave?

PureWave brings a sleek dark **Vinyl Wave** interface together with **100% client-side** streaming across Android, Windows Desktop, and Web — no custom backend servers, no ads, and no personal data sent anywhere.

- **Android App (`v1.0.3`)** — Full Jetpack Compose + Material 3 player powered by the Mochy Music `10.6.7` / BYOS architecture (`com.purewave.music`), Media3 ExoPlayer, FFmpeg decoder, native C++ Audio Lab DSP, Android Auto, custom Vinyl Wave splash/intro animation, `purewave-*` exports, dedicated `android-v*` updater, and hardened security checks.
- **Windows Desktop App (`web-desktop/`, `v1.0.3`)** — Electron desktop client (`PureWave Setup 1.0.3.exe`, NSIS installer) with `webSecurity` + `sandbox` enabled, strict CSP, HTTPS validation, Audio FX & 3D Stage, Playlist Import (links & CSV), Queue Autoplay Radio, System Tray, global media keys, keyboard shortcuts, window state persistence, and scoped API access to YouTube Music (InnerTube), Monochrome FLAC, JioSaavn AAC, and LRCLib.
- **Web Client (`web-desktop/`)** — React + Vite + TypeScript player with local dev proxies, drag-and-drop local audio, Home mood shelves, Playlists, Liked Songs, and synced lyrics.

---

## Features

| Feature | Android | Windows Desktop / Web |
| --- | :---: | :---: |
| **PureWave Vinyl Wave Branding & Icons** | ✅ | ✅ |
| **100% Client-Side (No Tracking / No Ads)** | ✅ | ✅ |
| **Monochrome Lossless FLAC** | ✅ | ✅ |
| **JioSaavn AAC (up to 320 kbps)** | ✅ | ✅ |
| **YouTube Music (InnerTube Catalog)** | Via `.mochypck` BYOS pack | ✅ Built-in (`YT → FLAC / AAC`) |
| **Synced Lyrics (LRCLib & more)** | ✅ | ✅ |
| **Home Page, Mood Shelves & Playlists** | ✅ | ✅ |
| **Local Audio Files Playback** | ✅ | ✅ |
| **Audio Lab DSP, EQ & 3D Stage** | ✅ (with USB DAC) | ✅ (Audio FX & 3D Stage) |
| **Playlist Import (Links & CSV)** | ✅ | ✅ |
| **System Tray, Media Keys & Shortcuts** | — | ✅ |
| **Privacy Policy & Terms Built-In** | ✅ | ✅ |

---

## Downloads (Releases)

Both the **Android APK** and **Windows Desktop installer (`.exe`)** are available in the **[Releases](https://github.com/nigam-30/PureWave/releases/latest)** section:
- **Android (`arm64-v8a` / `universal`):** Download the signed `PureWave` **`v1.0.3`** `.apk` (`com.purewave.music`, `android-v1.0.3-fix`) from **[Releases](https://github.com/nigam-30/PureWave/releases/latest)** (or grab the latest build artifact from **[Actions](https://github.com/nigam-30/PureWave/actions/workflows/purewave-android.yml)**).
- **Windows (`x64`):** Download **`PureWave Setup 1.0.3.exe`** from **[Releases](https://github.com/nigam-30/PureWave/releases/latest)**.

> **What's new in v1.0.3:**
> - **Android:** Renamed exports to `purewave-*`, hid/disabled the fork-blocked Module Store, removed automatic donate/support popups (optional About credits stay intact), and fixed the in-app updater & changelog screen to filter strictly for `android-v*` tags (no more downgrade prompts or Desktop release notes).
> - **Windows Desktop:** Added Audio FX & 3D Stage, Queue Autoplay Radio, dynamic Home picks, Playlist Import (links & CSV), Shuffle button, ErrorBoundary, `<audio>` error auto-skip, keyboard shortcuts, toast timer fix, local `blob:` cleanup, window state persistence, System Tray (minimize-to-tray), global media keys, and unit tests.

> **Upgrading Android from older `com.mochy.mochymusic` / `.debug` builds:**
> PureWave uses its own app ID (`com.purewave.music`) and points the in-app updater at `nigam-30/PureWave` (`android-v*` releases). Export a backup from your old app (**Settings → Backup & Restore → Backup**), install PureWave **`v1.0.3`**, restore your backup, and uninstall the old app. Every future update will overwrite in-place automatically.

> **Install notes:** Because these are free, unsigned/self-signed open-source builds outside app stores, Windows SmartScreen may show *"Windows protected your PC"* (**More info → Run anyway**) and Android Play Protect may show *"Unrecognized app"* (**More details → Install anyway**).

### Run From Source (Web & Desktop)
```bash
cd web-desktop
npm install
npm run dev       # Start local web player with built-in dev proxies
npm run dist:win  # Build Windows NSIS installer (release/PureWave Setup 1.0.3.exe)
```

---

## Privacy & Terms

- **[Privacy Policy](PRIVACY.md)** — Zero analytics, zero telemetry, zero passwords stored. Your playlists, likes, and listening history stay on your device.
- **[Terms of Use & Community Engagement](TERMS.md)** — GPL-3.0 open-source terms, free forever, and third-party source disclaimers.
- **[Attribution Notice](NOTICE)** — Complete third-party credits.

> [!NOTE]
> PureWave does not host or own any music, lyrics, or artwork. All streaming content comes from local files or third-party services that you choose to enable. Use responsibly and respect the terms of each service and your local laws.

---

## Credits & Upstream Attribution

PureWave is free, open-source software licensed under **[GPL-3.0](LICENSE)** and proudly credits every upstream project that made it possible:

| Project | Creator | Role |
| --- | --- | --- |
| **[Mochy Music](https://github.com/realidkroo/mochy-music)** | **[realidkroo](https://github.com/realidkroo)** | Primary upstream fork & Android/BYOS architecture |
| **[ViviMusic](https://github.com/vivizzz007/vivi-music)** | **[vivizzz007Z](https://github.com/vivizzz007Z)** | Upstream base of Mochy Music |
| **[Metrolist](https://github.com/MetrolistGroup/Metrolist)** | **[MetrolistGroup](https://github.com/MetrolistGroup)** | Core Android framework foundation |
| **[InnerTubeX](https://github.com/MetrolistGroup/innertubex)** | **[MetrolistGroup](https://github.com/MetrolistGroup)** | YouTube stream extraction library |
| **[Monochrome](https://github.com/monochrome-music/monochrome)** | **[monochrome-music](https://github.com/monochrome-music)** | Lossless FLAC streaming ecosystem |
| **[ArchiveTune](https://github.com/rukamori/ArchiveTune)** | **[Rukamori](https://github.com/rukamori)** | Design & inspiration |
| **[AutoEq](https://autoeq.app)** | — | Equalizer database |
| **[Kurl](https://github.com/johnshields/kurl)** | **John Shields** | Share link resolver |
| **[Redomi](https://github.com/acszo/Redomi)** | **acszo** | Cross-service track lookup |
| **Lyrics APIs** | [LRCLib](https://lrclib.net/), [SimpMusic](https://github.com/maxrave-dev/SimpMusic), [lrc.red](https://lrc.red), [LyricsPlus](https://github.com/ibratabian17/LyricsPlus), [Better Lyrics](https://github.com/better-lyrics/api), [Unison](https://github.com/better-lyrics/unison) | Synced & word-timed lyrics |

<!-- mochy-credit -->
<div align="center">
  <sub>Forked from <a href="https://github.com/realidkroo/mochy-music">Mochy Music</a> by realidkroo • Released under GPL-3.0</sub>
</div>
<!-- /mochy-credit -->
