/// <reference types="vitest/config" />
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development, `VIKUNJA_URL=http://host:port npm run dev` passes /api/v2 to that Vikunja,
// so the app and the API share one origin, as they do behind the reverse proxy in production.
const vikunja = process.env.VIKUNJA_URL

/** Which version this checkout is, or null without git or a repository: that never stops the build. */
function versionFromGit(): string | null {
  try {
    return execFileSync('sh', [join(import.meta.dirname, 'scripts/version-from-git.sh')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null
  } catch {
    return null
  }
}

export default defineConfig({
  plugins: [react()],
  define: { __VERSION_FROM_GIT__: JSON.stringify(versionFromGit()) },
  server: vikunja ? { proxy: { '/api/v2': { target: vikunja, changeOrigin: true } } } : undefined,
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Stamp dates print in the user's time zone; pin it so tests read the same everywhere.
    env: { TZ: 'UTC' },
    // A busy computer slows the tests down; only one that hangs should fail (see also `setup.ts`).
    testTimeout: 20_000,
  },
})
