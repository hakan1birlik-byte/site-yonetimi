import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// base './': GitHub Pages'te alt klasörde de çalışır
export default defineConfig({ base: './', plugins: [react(), tailwindcss()], server: { port: 5173, strictPort: true }, build: { chunkSizeWarningLimit: 2500 } })
