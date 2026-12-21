import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    // Keep the dev pre-bundler focused on dependencies used by the game. Vite's
    // default HTML crawl also picks up isolated browser-test harnesses in scripts/;
    // in Docker that scan delays the first request to the game page.
    entries: ['index.html'],
    noDiscovery: true,
    holdUntilCrawlEnd: false,
    include: [
      'react',
      'react-dom/client',
      '@react-three/fiber',
    ],
    // Three.js ships native ESM and is loaded on demand by scene modules. Keep
    // its large module graph out of the cold-start pre-bundle.
    exclude: ['three'],
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: ['web', 'localhost', '127.0.0.1'],
    watch: {
      usePolling: process.env.CHOKIDAR_USEPOLLING === 'true',
      interval: Number(process.env.CHOKIDAR_INTERVAL_MS ?? 1000),
      ignored: [
        '**/.git/**',
        '**/.pnpm-store/**',

        // Isolated browser profiles contain bundled browser UI, not application sources.

        '**/tmp/**',
        '**/backups/**',
        '**/node_modules/**',
        '**/apps/api/**',
        '**/apps/realtime/**',
        '**/migrations/**',
        '**/scripts/**',
        '**/docs/**',
        // Versioned release snapshots are consumed by the API/content pipeline,
        // not imported by the Vite client. Polling ~3,200 snapshot files in the
        // Windows Docker bind mount saturates the dev server and stalls requests.
        '**/content/campaign-*/**',
        '**/coverage/**',
        '**/dist/**',
      ],
    },
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000',
        changeOrigin: true,
        ws: true,
      },
      '/realtime': {
        target: process.env.REALTIME_PROXY_TARGET ?? 'http://127.0.0.1:3100',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    allowedHosts: ['localhost', '127.0.0.1', 'preview'],
  },
});
