/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development, `VIKUNJA_URL=http://host:port npm run dev` passes /api/v2 to that Vikunja,
// so the app and the API share one origin, as they do behind the reverse proxy in production.
const vikunja = process.env.VIKUNJA_URL

export default defineConfig({
  plugins: [react()],
  server: vikunja ? { proxy: { '/api/v2': { target: vikunja, changeOrigin: true } } } : undefined,
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Stamp dates print in the user's time zone; pin it so tests read the same everywhere.
    env: { TZ: 'UTC' },
  },
})
