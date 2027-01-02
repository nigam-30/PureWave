const { app, BrowserWindow, globalShortcut, Menu, screen, session, shell, Tray } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let mainWindow = null;
let tray = null;
let isQuitting = false;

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

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  const defaults = { width: 1240, height: 800, maximized: false };
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const saved = JSON.parse(raw);
    const width = Number.isFinite(saved.width) ? Math.max(920, Math.round(saved.width)) : defaults.width;
    const height = Number.isFinite(saved.height) ? Math.max(620, Math.round(saved.height)) : defaults.height;
    const maximized = Boolean(saved.maximized);
    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      const display = screen.getDisplayMatching({ x: saved.x, y: saved.y, width, height });
      const area = display.workArea;
      const inBounds =
        saved.x >= area.x - width + 100 &&
        saved.x <= area.x + area.width - 100 &&
        saved.y >= area.y &&
        saved.y <= area.y + area.height - 80;
      if (inBounds) return { width, height, x: Math.round(saved.x), y: Math.round(saved.y), maximized };
    }
    return { width, height, maximized };
  } catch {
    return defaults;
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const maximized = win.isMaximized();
    const bounds = maximized ? win.getNormalBounds() : win.getBounds();
    fs.writeFileSync(
      getWindowStatePath(),
      JSON.stringify({ width: bounds.width, height: bounds.height, x: bounds.x, y: bounds.y, maximized }),
      'utf8',
    );
  } catch {
    // ignore disk errors
  }
}

function dispatchMediaKey(action) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents
    .executeJavaScript(`window.dispatchEvent(new CustomEvent('purewave-media-key', { detail: ${JSON.stringify(action)} }));`)
    .catch(() => {});
}

function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function setupTray() {
  if (tray) return;
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico');
  if (!fs.existsSync(iconPath)) return;
  try {
    tray = new Tray(iconPath);
    tray.setToolTip('PureWave — Hi-Fi Music Player');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Show PureWave', click: restoreMainWindow },
        { type: 'separator' },
        { label: 'Play / Pause', click: () => dispatchMediaKey('toggle') },
        { label: 'Next Track', click: () => dispatchMediaKey('next') },
        { label: 'Previous Track', click: () => dispatchMediaKey('prev') },
        { type: 'separator' },
        {
          label: 'Quit PureWave',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]),
    );
    tray.on('click', restoreMainWindow);
    tray.on('double-click', restoreMainWindow);
  } catch {
    tray = null;
  }
}

function registerMediaShortcuts() {
  const bindings = [
    ['MediaPlayPause', 'toggle'],
    ['MediaNextTrack', 'next'],
    ['MediaPreviousTrack', 'prev'],
  ];
  for (const [accelerator, action] of bindings) {
    try {
      globalShortcut.register(accelerator, () => dispatchMediaKey(action));
    } catch {
      // ignore if another app already owns the key
    }
  }
}

function createWindow() {
  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  const allowedAppUrl = pathToFileURL(indexPath).href;
  const state = loadWindowState();

  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    ...(Number.isFinite(state.x) && Number.isFinite(state.y) ? { x: state.x, y: state.y } : {}),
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
  mainWindow = win;
  if (state.maximized) win.maximize();

  win.on('close', (event) => {
    saveWindowState(win);
    if (!isQuitting && tray && process.platform !== 'darwin') {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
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
  setupTray();
  registerMediaShortcuts();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else restoreMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (mainWindow) saveWindowState(mainWindow);
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (!tray || isQuitting)) app.quit();
});
