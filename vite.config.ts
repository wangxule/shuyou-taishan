import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base keeps the app portable for GitHub Pages subpaths and local preview.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 3500 },
})
