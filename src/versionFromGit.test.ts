import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'

const SCRIPT = 'scripts/version-from-git.sh'

let outer: string
let app: string

/** Without git's own variables: a GIT_DIR from outside would send these calls to a real repository. */
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))

/** Git in the throwaway folder, without the user's own settings. */
function git(folder: string, ...args: string[]) {
  const person = { GIT_AUTHOR_NAME: 'Ada', GIT_AUTHOR_EMAIL: 'ada@example.com', GIT_COMMITTER_NAME: 'Ada', GIT_COMMITTER_EMAIL: 'ada@example.com' }
  return execFileSync('git', args, { cwd: folder, env: { ...cleanEnv, ...person, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' }, encoding: 'utf8', stdio: 'pipe' }).trim()
}
const commit = () => git(app, 'commit', '--allow-empty', '-m', 'A commit')
const hash = () => git(app, 'rev-parse', '--short=7', 'HEAD')
const version = () => execFileSync('sh', [join(app, SCRIPT)], { env: cleanEnv, encoding: 'utf8', stdio: 'pipe' }).trim()

beforeEach(() => {
  outer = mkdtempSync(join(tmpdir(), 'version-from-git-'))
  app = join(outer, 'app')
  mkdirSync(join(app, 'scripts'), { recursive: true })
  cpSync(resolve(SCRIPT), join(app, SCRIPT))
})
afterEach(() => rmSync(outer, { recursive: true }))

test('only `v` and three numbers is a version; the nearest one counts, with the commits since', () => {
  git(app, 'init')
  commit()
  git(app, 'tag', 'v1.20.3')
  expect(version()).toBe(`v1.20.3-0-g${hash()}`)

  commit()
  for (const tag of ['v2.0', 'v2', '2.0.0', 'v2.0.0-rc1', 'v2.0.0.1', 'vv2.0.0', 'v2.0.0v', 'v2.0.x', 'app/v2.0.0', 'nightly']) git(app, 'tag', tag)
  expect(version()).toBe(`v1.20.3-1-g${hash()}`)
})

test('without a version tag it is only the short hash', () => {
  git(app, 'init')
  commit()
  git(app, 'tag', 'nightly')
  expect(version()).toBe(hash())
})

test('without a repository it fails, also inside another repository', () => {
  expect(version).toThrow()
  git(outer, 'init')
  git(outer, 'commit', '--allow-empty', '-m', 'Another project')
  expect(version).toThrow()
})
