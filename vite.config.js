import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: '/dossier/',
  test: {
    // Tests run through Vite's resolver so `?url` imports and the pdf.js
    // worker resolve exactly as they do in the app. Running them under bare
    // node instead means testing a different module graph than ships.
    environment: 'node',
    include: ['src/**/*.test.js'],
  },
})
