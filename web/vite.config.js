import http from 'node:http';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Saat pengembangan, /api dan /iserver diteruskan ke server Express (api/) di port 5070.
// Proxy tanpa keep-alive (2026-12-14): koneksi lama yang sudah ditutup Express (5 detik menganggur,
// mis. selama mengetik di halaman login) tidak dipakai ulang → tidak ada lagi ECONNRESET di klik login pertama.
const agent = new http.Agent({ keepAlive: false });
const keApi = { target: 'http://127.0.0.1:5070', agent };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': keApi,
      '/iserver': keApi,
    },
  },
  build: { chunkSizeWarningLimit: 4000 },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.js'],
  },
});
