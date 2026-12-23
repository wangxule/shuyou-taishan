import { defineConfig } from 'vite'
import { pwaServiceWorkerPlugin } from './scripts/pwa-build.mjs'

export default defineConfig({
  base: './',
  server: { port: 4180, strictPort: true, host: '127.0.0.1' },
  preview: { port: 4180, strictPort: true, host: '127.0.0.1' },
  build: { target: 'es2022', chunkSizeWarningLimit: 6000 },
  plugins: [pwaServiceWorkerPlugin()],
})
