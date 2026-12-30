import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.purewave.music',
  appName: 'PureWave',
  webDir: 'dist',
  backgroundColor: '#07060c',
  ios: {
    contentInset: 'never',
    backgroundColor: '#07060c',
    preferredContentMode: 'mobile',
    allowsLinkPreview: false,
    limitsNavigationsToAppBoundDomains: false,
  },
  server: {
    // Keep WKWebView locked down to packaged local assets; external links open in Safari.
    allowNavigation: [],
  },
  plugins: {
    CapacitorHttp: {
      // Routes fetch/HTTP calls through native iOS URLSession (no CORS blocks, zero backend server).
      enabled: true,
    },
  },
};

export default config;
