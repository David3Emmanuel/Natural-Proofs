import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
    watch: {
      // Editors that save atomically leave short-lived temp files behind. On
      // Windows the file watcher can trip over those if they vanish mid-watch.
      ignored: ['**/.*.tmpdir/**', '**/.*.tmp'],
      usePolling: true,
      interval: 250,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
