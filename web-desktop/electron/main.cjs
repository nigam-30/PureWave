const { app, BrowserWindow, session, shell } = require('electron');
const path = require('path');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

function setupNetworkHeaders() {
  const filter = {
    urls: [
      'https://*.youtube.com/*',
      'https://*.jiosaavn.com/*',
      'https://*.monochrome.st/*',
      'https://lrclib.net/*',
    ],
  };

  session.defaultSession.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
    const headers = { ...details.requestHeaders };
    headers['User-Agent'] = details.url.includes('monochrome.st') ? 'PureWave/1.0' : UA;
    if (details.url.includes('music.youtube.com')) {
      headers['Origin'] = 'https://music.youtube.com';
      headers['Referer'] = 'https://music.youtube.com/';
    }
    if (details.url.includes('jiosaavn.com')) {
      headers['Cookie'] = 'explicit_content=1';
    }
    callback({ requestHeaders: headers });
  });

  // Allow 100% client-side calls from file:// renderer without CORS blocks
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...(details.responseHeaders || {}) };
    delete responseHeaders['access-control-allow-origin'];
    delete responseHeaders['Access-Control-Allow-Origin'];
    delete responseHeaders['access-control-allow-headers'];
    delete responseHeaders['Access-Control-Allow-Headers'];
    responseHeaders['Access-Control-Allow-Origin'] = ['*'];
    responseHeaders['Access-Control-Allow-Headers'] = ['*'];
    responseHeaders['Access-Control-Allow-Methods'] = ['GET, POST, OPTIONS'];
    callback({ responseHeaders });
  });
}

function createWindow() {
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
      webSecurity: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  setupNetworkHeaders();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
