import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
    proxy: {
      '/proxy/jiosaavn': {
        target: 'https://www.jiosaavn.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy\/jiosaavn/, ''),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          Cookie: 'explicit_content=1',
        },
      },
      '/proxy/monochrome': {
        target: 'https://conductor.monochrome.st',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy\/monochrome/, ''),
        headers: {
          'User-Agent': 'PureWave/1.0',
        },
      },
      '/proxy/ytmusic': {
        target: 'https://music.youtube.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy\/ytmusic/, ''),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          Origin: 'https://music.youtube.com',
          Referer: 'https://music.youtube.com/',
        },
      },
    },
  },
});
