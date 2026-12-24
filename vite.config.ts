/// <reference types="vitest/config" />
import { execFileSync } from 'node:child_process'
import { dirname } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development, `VIKUNJA_URL=http://host:port npm run dev` passes /api/v2 to that Vikunja,
// so the app and the API share one origin, as they do behind the reverse proxy in production.
const vikunja = process.env.VIKUNJA_URL

/**
 * What git says about the last commit: "v1.0.0-3-gabc1234" is three commits past the nearest version tag,
 * "abc1234" a commit with no such tag. Null without git or a repository: that never stops the build.
 */
function versionFromGit(): string | null {
  const root = import.meta.dirname
  try {
    return execFileSync(
      'git',
      // Only `v` and three numbers is a version: nothing but digits and dots after the v, and no third dot.
      // deploy/smoke-test/run.sh asks the same way.
      ['describe', '--tags', '--long', '--always', '--abbrev=7', '--match=v[0-9]*.[0-9]*.[0-9]*', '--exclude=*[!v0-9.]*', '--exclude=?*v*', '--exclude=*.*.*.*'],
      // The ceiling keeps git from answering for another repository that this folder lies in.
      { cwd: root, env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(root) }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim() || null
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
  },
})
