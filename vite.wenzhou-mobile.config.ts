import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  publicDir: false,
  build: {
    target: 'chrome110',
    outDir: 'dist-wenzhou-mobile',
    rollupOptions: { input: 'wenzhou-mobile.html' },
  },
})
