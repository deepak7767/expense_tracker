import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

// Two pages: index.html (your login page) and dashboard.html (React app)
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), dashboard: resolve(__dirname, 'dashboard.html') },
    },
  },
})
