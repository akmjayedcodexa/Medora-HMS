import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The frontend runs as an independent SPA on port 5173. During development
// Vite proxies /api to the Express server on port 4000, keeping auth cookies
// same-origin. In production, configure VITE_API_URL to the deployed API.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: false,
      },
      '/uploads': {
        target: 'http://localhost:4000',
        changeOrigin: false,
      },
    },
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
});
