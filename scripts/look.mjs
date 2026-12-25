/**
 * Looks at the app in a real browser: serves it with the fake Vikunja behind it, goes through it in
 * the desktop and the iPhone layout, and saves screenshots. The real Vikunja is never contacted.
 *
 *   npm run look                    the tour below
 *   npm run look -- steps.mjs       your own steps: a module whose default export replaces the tour
 *   npm run look -- --serve         only serve it, to try it by hand (log in as ada / correct horse)
 *
 * It fails on an error in the page, a call the fake forbids, a page wider than the screen, or a front
 * whose parts aren't where they belong (`checkFront`). CI runs the tour. Uses the installed Chrome.
 */
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { getResponse } from 'msw'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const LAYOUTS = {
  desktop: { viewport: { width: 1200, height: 900 } },
  phone: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}

const checkItem = (text, checked = false) =>
  `<li data-checked="${checked}" data-type="taskItem"><label><input type="checkbox"${checked ? ' checked="checked"' : ''}><span></span></label><div><p>${text}</p></div></li>`

/** Invented cards that show most of what a card can hold. */
function seed(fake) {
  fake.reset()
  fake.clearProjects()
  fake.addUser({ username: 'grace', password: 'hopper' })
  const note = (comment, day, author) => ({ comment: `<p>${comment}</p>`, created: `2026-05-${day}T12:00:00Z`, author })
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Inbox', tasks: ['Repot the monstera.'] },
      {
        title: 'Open',
        tasks: [
          {
            title: '🏠 Replace the silicone seal around the bathtub.', labels: ['Home'], priority: 5,
            description:
              '<p>The old seal is <strong>greying</strong> at the corners; ask <mention-user data-id="grace" data-label="Grace" data-mention-suggestion-char="@"></mention-user> or see <a href="https://example.org/seal">this guide</a>.</p>' +
              `<ul data-type="taskList">${checkItem('Buy white silicone', true)}${checkItem('Remove the old bead')}${checkItem('Let it dry overnight')}</ul>`,
            comments: [
              note('wait for the sale', 10),
              note('the shop on the corner has it', 11, 'grace'),
              note('the joint has to be completely dry before the new bead goes in, or it will not hold. '.repeat(5), 12),
              { ...note('', 13), comment: '<s><p>borrow the caulking gun</p></s>' },
              ...[14, 15, 16, 17, 18].map((day) => note(`tried the corner by the taps, part ${day - 13}`, day)),
            ],
          },
          // Everything that can push the parts of the front about: tracings that wrap on a phone, a DO NOW stamp and a text that scrolls.
          { title: 'Oil the wooden cutting boards.', labels: ['Home', 'Garden', 'Kitchen', 'Woodwork', 'Repairs'], priority: 5, description: `<p>${'Rub the oil in along the grain and leave it to soak. '.repeat(90)}</p>` },
          // A checklist as other clients write it, without boxes.
          {
            title: 'Sort the drawer of old cables.',
            description: '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Empty it on the table</p></li><li data-type="taskItem" data-checked="false"><p>Test the USB cables</p></li></ul>',
          },
        ],
      },
      { title: 'Doing' },
      { title: 'Done', tasks: ['Descale the kettle.'] },
    ],
  })
  fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds', tasks: ['Mulch the roses.'] }] })
  const dropped = fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle.'] }] })
  fake.relate('🏠 Replace the silicone seal around the bathtub.', 'related', 'Oil the wooden cutting boards.')
  fake.relate('🏠 Replace the silicone seal around the bathtub.', 'blocking', 'Descale the kettle.')
  return { withdrawalCabinets: { ada: dropped.id } }
}

/**
 * The tour. Steps get:
 * - `page`: the Playwright page, logged in, at the first card of the first drawer
 * - `logIn()`: logs in on the login card; already done once before the steps
 * - `button(name)`: the button with exactly this name
 * - `drawer(name)`: opens a drawer
 * - `shot(name)`: saves a screenshot, once nothing moves any more
 * - `check(what, holds)`: reports a problem unless `holds`
 * - `fake`: the fake Vikunja (`fake.fail(…)`, `fake.writes`, …), with the cards from `seed`
 * - `layout`: 'desktop' or 'phone'; they run once in each, every time from the start
 *
 * To show other data, change it in `fake` and call `page.reload()`: the login lasts, so don't log in again.
 */
async function tour({ page, logIn, button, drawer, shot, check, fake, layout }) {
  const phone = layout === 'phone'
  const file = async () => { if (phone) await button('File…').click() }
  await drawer('Open')
  await shot('front')
  await checkFront(page, check)
  await page.getByRole('navigation', { name: 'Cards in this drawer' }).getByRole('button', { name: /Oil the wooden/ }).click()
  await shot('long-front')
  const lines = await checkFront(page, check)
  if (phone) check('the long tracings wrap, so that the checks see it', lines > 1)
  const scrolled = await page.locator('.card-text').evaluate((text) => { text.scrollTop = 300; return text.scrollTop })
  check('the long text scrolls, so that the next check sees it', scrolled === 300)
  const { text, stamp } = await frontParts(page)
  check('the DO NOW stamp stays in view when the text scrolls', stamp.top >= text.top && stamp.bottom <= text.bottom)
  await drawer('Open')
  await page.getByRole('combobox', { name: 'Priority' }).selectOption('Medium')
  await page.getByText('Priority set to Medium.').waitFor()
  await shot('slip')
  // It would lie over what comes next.
  await page.getByText('Priority set to Medium.').waitFor({ state: 'detached' })
  await button('Turn over').click()
  await page.getByRole('list', { name: 'Pencil notes' }).waitFor()
  await shot('back')
  await button('Next continuation card').click()
  await shot('continuation-card')
  await button('Front').click()
  await file()
  if (phone) await shot('file-sheet')
  await button(phone ? 'Retype card' : 'Retype title & description').click()
  await page.getByRole('textbox', { name: 'Description' }).waitFor()
  await shot('retype')
  await button('Cancel').click()
  fake.fail('PUT', /\/buckets\/\d+\/tasks$/, 412)
  await file()
  await button('Doing').click()
  await page.getByRole('alert').waitFor()
  await shot('error-slip')
  await drawer('Doing')
  await shot('empty-drawer')
  await button('Log out').click()
  await button('Log in').waitFor()
  await shot('login-card')
  fake.fail('GET', /^\/projects$/, 'network')
  await logIn()
  await button('Try again').waitFor()
  await shot('not-loaded')
}

/** Where the parts of the front on view are. Tests run without a layout, so only a browser can tell. */
function frontParts(page) {
  return page.evaluate(() => {
    const at = (selector) => document.querySelector(selector).getBoundingClientRect()
    /** Where the letters are, without the room above and below them in their line. */
    const letters = (selector) => {
      const range = document.createRange()
      range.selectNodeContents(document.querySelector(selector))
      const lines = [...range.getClientRects()]
      return { top: Math.min(...lines.map((r) => r.top)), bottom: Math.max(...lines.map((r) => r.bottom)), lines: new Set(lines.map((r) => r.top)).size }
    }
    /** A line or frame drawn with a pseudo-element, from its place in the element. */
    const drawn = (selector, pseudo) => {
      const { top, height } = getComputedStyle(document.querySelector(selector), pseudo)
      const start = at(selector).top + parseFloat(top)
      return { top: start, bottom: start + parseFloat(height) }
    }
    const plain = ({ top, bottom }) => ({ top, bottom })
    return {
      text: plain(at('.card-text')), stampPlace: plain(at('.stamp-do-now-place')), stamp: plain(at('.stamp-do-now')), titleLine: plain(at('.card-title')),
      tracings: letters('.tracings'), title: letters('.card-title'), redLine: drawn('.card-head', '::after'), priorityFrame: drawn('.priority-frame', '::before'),
    }
  })
}

/** Checks the front of a DO NOW card, not scrolled; resolves to how many lines its tracings take. */
async function checkFront(page, check) {
  const { stampPlace, titleLine, tracings, title, redLine, priorityFrame } = await frontParts(page)
  check('the red line is between the tracings and the title', tracings.bottom <= redLine.top && redLine.bottom <= title.top)
  check('the priority frame stays clear of the tracings', priorityFrame.bottom <= tracings.top)
  check('the DO NOW stamp is measured from the title', Math.abs(stampPlace.top - titleLine.top) <= 1)
  return tracings.lines
}

const root = fileURLToPath(new URL('..', import.meta.url))
const arg = process.argv[2]
// Otherwise the dev server would pass calls on to a real Vikunja.
delete process.env.VIKUNJA_URL

let fake
let config
/** Answers the API and the configuration in place of Vikunja and the proxy; everything else is Vite's. */
const fakeVikunja = {
  name: 'fake-vikunja',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url.startsWith('/catalogue-config.json')) return res.setHeader('Content-Type', 'application/json').end(JSON.stringify(config))
      if (!req.url.startsWith('/api/')) return next()
      answer(req, res).catch(next)
    })
  },
}

async function answer(req, res) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const response = await getResponse(fake.handlers(), new Request(new URL(req.url, 'http://localhost'), {
    method: req.method,
    headers: Object.entries(req.headers).filter(([name]) => !/^(connection|host|content-length|transfer-encoding)$/.test(name)),
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  }))
  // `fake.fail(…, 'network')`: the connection breaks.
  if (response?.type === 'error') return req.socket.destroy()
  res.statusCode = response?.status ?? 404
  response?.headers.forEach((value, name) => res.setHeader(name, value))
  res.end(response ? Buffer.from(await response.arrayBuffer()) : undefined)
}

const server = await createServer({ root, plugins: [fakeVikunja], logLevel: 'error', server: { host: '127.0.0.1', port: 5199 } })
fake = (await server.ssrLoadModule('/src/test/fakeVikunja.ts')).fake
config = seed(fake)
await server.listen()
const address = server.resolvedUrls.local[0]

if (arg === '--serve') {
  console.log(`${address}  (ada / correct horse; Ctrl+C stops it)`)
} else {
  process.exitCode = await look(arg ? (await import(pathToFileURL(resolve(arg)))).default : tour)
  await server.close()
}

/** Runs the steps in both layouts; resolves to the exit code. */
async function look(steps) {
  const folder = await mkdtemp(join(tmpdir(), 'card-catalogue-look-'))
  const problems = []
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    for (const [layout, device] of Object.entries(LAYOUTS)) {
      const problem = (text) => problems.push(`${layout}: ${text}`)
      config = seed(fake)
      const page = await (await browser.newContext(device)).newPage()
      page.setDefaultTimeout(8000)
      page.on('pageerror', (error) => problem(`error in the page: ${error.message}`))
      const button = (name) => page.getByRole('button', { name, exact: true })
      let count = 0
      const shot = async (name) => {
        await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)))
        const path = join(folder, `${layout}-${++count}-${name}.png`)
        await page.screenshot({ path })
        console.log(path)
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        if (over > 0) problem(`“${name}” is ${over} px wider than the screen`)
      }
      try {
        const logIn = async () => {
          await page.getByLabel('Username').fill('ada')
          await page.getByLabel('Password').fill('correct horse')
          await button('Log in').click()
        }
        await page.goto(address)
        await logIn()
        await page.getByRole('heading', { level: 1 }).waitFor()
        const drawer = (name) => page.getByRole('navigation', { name: 'Drawers' }).getByRole('button', { name: new RegExp(`^${name}`) }).click()
        const check = (what, holds) => { if (!holds) problem(`not so: ${what}`) }
        await steps({ page, logIn, button, drawer, shot, check, fake, layout })
      } catch (error) {
        await shot('stopped-here').catch(() => {})
        problem(`stopped: ${error.stack.split('\n').filter((line) => !line.includes('node_modules')).join('\n')}`)
      }
      for (const violation of fake.takeViolations()) problem(`forbidden call: ${violation}`)
      await page.context().close()
    }
  } finally {
    await browser.close()
  }
  console.log(problems.length ? `\nProblems:\n${problems.join('\n')}` : '\nNo problems found.')
  return problems.length ? 1 : 0
}
