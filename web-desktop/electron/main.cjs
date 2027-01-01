const { app, BrowserWindow, session, shell } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

const API_URL_FILTER = {
  urls: [
    'https://*.youtube.com/*',
    'https://youtu.be/*',
    'https://www.jiosaavn.com/*',
    'https://*.monochrome.st/*',
    'https://lrclib.net/*',
    'https://open.spotify.com/*',
    'https://spotify.link/*',
    'https://spotify.app.link/*',
    'https://spoti.fi/*',
    'https://music.apple.com/*',
    'https://itunes.apple.com/*',
    'https://apple.co/*',
    'https://api.tidal.com/*',
    'https://tidal.com/*',
    'https://listen.tidal.com/*',
    'https://link.tidal.com/*',
    'https://api.deezer.com/*',
    'https://*.deezer.com/*',
    'https://deezer.page.link/*',
    'https://link.deezer.com/*',
    'https://dzr.page.link/*',
  ],
};

// Needed so streamed audio can pass through Web Audio API (EQ / Spatial / 8D / Reverb) without being muted by CORS.
const AUDIO_CORS_FILTER = {
  urls: [
    'https://*.saavncdn.com/*',
    'https://*.monochrome.st/*',
    'https://*.googlevideo.com/*',
  ],
};

function setupPermissions() {
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });
}

function setupNetworkHeaders() {
  session.defaultSession.webRequest.onBeforeSendHeaders(API_URL_FILTER, (details, callback) => {
    const headers = { ...details.requestHeaders };
    headers['User-Agent'] = details.url.includes('monochrome.st') ? 'PureWave/1.0' : UA;
    if (details.url.includes('music.youtube.com')) {
      headers['Origin'] = 'https://music.youtube.com';
      headers['Referer'] = 'https://music.youtube.com/';
    }
    if (details.url.includes('www.jiosaavn.com')) {
      headers['Cookie'] = 'explicit_content=1';
    }
    callback({ requestHeaders: headers });
  });

  // Scope CORS headers strictly to known music APIs & audio CDNs so webSecurity stays enabled
  const applyCors = (details, callback) => {
    const responseHeaders = { ...(details.responseHeaders || {}) };
    delete responseHeaders['access-control-allow-origin'];
    delete responseHeaders['Access-Control-Allow-Origin'];
    delete responseHeaders['access-control-allow-headers'];
    delete responseHeaders['Access-Control-Allow-Headers'];
    delete responseHeaders['access-control-allow-methods'];
    delete responseHeaders['Access-Control-Allow-Methods'];
    responseHeaders['Access-Control-Allow-Origin'] = ['*'];
    responseHeaders['Access-Control-Allow-Headers'] = ['*'];
    responseHeaders['Access-Control-Allow-Methods'] = ['GET, POST, OPTIONS'];
    callback({ responseHeaders });
  };

  session.defaultSession.webRequest.onHeadersReceived(API_URL_FILTER, applyCors);
  session.defaultSession.webRequest.onHeadersReceived(AUDIO_CORS_FILTER, applyCors);
}

function createWindow() {
  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  const allowedAppUrl = pathToFileURL(indexPath).href;

  const win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 920,
    minHeight: 620,
    backgroundColor: '#07060c',
    title: 'PureWave — Hi-Fi Music Player',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (url === allowedAppUrl || url.startsWith(`${allowedAppUrl}#`)) return;
    event.preventDefault();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
  });

  win.loadFile(indexPath);
}

app.whenReady().then(() => {
  setupPermissions();
  setupNetworkHeaders();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
