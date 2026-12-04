import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: ['web', 'localhost', '127.0.0.1'],
    watch: {
      usePolling: process.env.CHOKIDAR_USEPOLLING === 'true',
      interval: Number(process.env.CHOKIDAR_INTERVAL_MS ?? 1000),
      ignored: [
        '**/.git/**',
        '**/.pnpm-store/**',
        '**/backups/**',
        '**/node_modules/**',
        '**/apps/api/**',
        '**/apps/realtime/**',
        '**/migrations/**',
        '**/scripts/**',
        '**/docs/**',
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
