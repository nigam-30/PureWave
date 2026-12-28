# PureWave Web & Desktop Client

100% client-side **PureWave** companion player for Web and Desktop (GPL-3.0).
Forked from [Mochy Music](https://github.com/realidkroo/mochy-music) by **realidkroo**.

## Features
- **Monochrome** lossless FLAC search & streaming (with custom Conductor / Streamer / Relay server support)
- **JioSaavn** AAC search & client-side DES stream decryption (320 / 160 / 96 kbps)
- **LRCLib** synced & plain lyrics with click-to-seek
- **Local Files** drag-and-drop playback (FLAC, MP3, M4A, AAC, OGG, Opus, WAV)
- **PureWave Vinyl Wave** branding & dark hi-fi interface

## Run Locally
```bash
cd web-desktop
npm install
npm run dev
```

## Build for Production
```bash
npm run build
```
*(Can be wrapped directly into a native Desktop app with Tauri or Electron so requests bypass browser CORS restrictions.)*
