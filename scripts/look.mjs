/**
 * Looks at the app in a real browser: serves it with the fake Vikunja behind it, goes through it in
 * the desktop and the iPhone layout, and saves screenshots. The real Vikunja is never contacted.
 *
 *   npm run look                    the tour below
 *   npm run look -- steps.mjs       your own steps: a module whose default export replaces the tour
 *   LAYOUT=phone npm run look       only one layout (or desktop); without it the two run side by side
 *   npm run look -- --serve         only serve it, to try it by hand (log in as ada / correct horse)
 *   npm run look -- --serve-lan     the same for a phone on the same network; it serves only the built app, not the project's files
 *   npm run look -- --serve-lan --measure   the same with a panel that shows which heights the phone reports (scripts/measure-panel.js)
 *
 * It fails on an error in the page, a call the fake forbids, a page wider than the screen, or a front
 * whose parts aren't where they belong (`checkFront`). CI runs the tour. Uses the installed Chrome.
 */
import { spawn } from 'node:child_process'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { getResponse } from 'msw'
import { chromium } from 'playwright-core'
import { build, createServer, preview } from 'vite'

const LAYOUTS = {
  desktop: { viewport: { width: 1200, height: 900 } },
  phone: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
const only = process.env.LAYOUT
if (only && !(only in LAYOUTS)) throw new Error(`There is no layout “${only}”, only ${Object.keys(LAYOUTS).join(' and ')}.`)

const checkItem = (text, checked = false) =>
  `<li data-checked="${checked}" data-type="taskItem"><label><input type="checkbox"${checked ? ' checked="checked"' : ''}><span></span></label><div><p>${text}</p></div></li>`

const ERRANDS = ['Return the library books.', 'Buy linseed oil.', 'Ask about the attic key.', 'Post the parcel.', 'Collect the shoes.']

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
            title: '🏠 Replace the silicone seal around the bathtub.', labels: ['Workshop'], priority: 5,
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
          // Everything that can push the parts of the front about: a see-also that wraps on a phone, a DO NOW stamp and a text that scrolls.
          { title: 'Oil the wooden cutting boards.', labels: ['Home', 'Garden'], priority: 5, description: `<p>${'Rub the oil in along the grain and leave it to soak. '.repeat(90)}</p>` },
          // A checklist as other clients write it, without boxes.
          {
            title: 'Sort the drawer of old cables.',
            description: '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Empty it on the table</p></li><li data-type="taskItem" data-checked="false"><p>Test the USB cables</p></li></ul>',
          },
        ],
      },
      { title: 'Doing' },
      { title: 'Done', tasks: ['Descale the kettle.', ...ERRANDS] },
    ],
  })
  fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds', tasks: ['Mulch the roses.', 'Prune the hedge.'] }] })
  const dropped = fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle.'] }] })
  // A call number about as long as they get, WRKSHP 168 …, to see that it fits beside the priority.
  fake.task('🏠 Replace the silicone seal around the bathtub.').index = 168
  fake.relate('🏠 Replace the silicone seal around the bathtub.', 'related', 'Oil the wooden cutting boards.')
  fake.relate('🏠 Replace the silicone seal around the bathtub.', 'blocking', 'Descale the kettle.')
  for (const other of [...ERRANDS, 'Mulch the roses.', 'Prune the hedge.', 'Learn to juggle.']) fake.relate('Oil the wooden cutting boards.', 'related', other)
  return { withdrawalCabinets: { ada: dropped.id } }
}

/**
 * The tour. Steps get:
 * - `page`: the Playwright page, logged in, at the first card of the first drawer
 * - `logIn()`: logs in on the login card; already done once before the steps
 * - `button(name)`: the button with exactly this name
 * - `drawer(name)`: opens a drawer
 * - `shot(name)`: saves a screenshot, once nothing moves any more
 * - `shotAt(name, ms)`: saves a screenshot of what is moving, `ms` into its animation; call it right after what sets it off
 * - `finger(type, x)`: 'down', 'move' or 'up' at `x` on the card on view, as the mouse doesn't swipe. An event the browser itself knows nothing of
 * - `touch`: a real finger, where it matters whether the browser scrolls, taps or leaves it to the app: `touch.down(x, y)`, `touch.drag(x, y)`
 *   to there in ten moves, `touch.up()`. Only in the phone layout
 * - `slide(selector, act, until)`: where the top of that element is, frame by frame, from before `act()` until `until()` has resolved: `[{ at, top }]`,
 *   with `at` in ms. A screenshot doesn't show a jump
 * - `homeScreen(on)`: the page is as if opened from the home screen, or no longer
 * - `safeAreas({ top, bottom })`: what an iPhone keeps for its status bar and home indicator; 0 until told otherwise
 * - `gone(slip)`: lets the time pass that a slip shows, without waiting for it
 * - `check(what, holds)`: reports a problem unless `holds`
 * - `fake`: the fake Vikunja (`fake.fail(…)`, `fake.writes`, …), with the cards from `seed`
 * - `layout`: 'desktop' or 'phone'; they run once in each, every time from the start
 *
 * To show other data, change it in `fake` and call `page.reload()`: the login lasts, so don't log in again.
 */
async function tour(steps) {
  const { page, logIn, button, drawer, shot, finger, gone, check, fake, layout } = steps
  const phone = layout === 'phone'
  const file = async () => { if (phone) await button('File').click() }
  await drawer('Open')
  await shot('front')
  await checkFront(page, check)
  check('the first card has the pencil asterisk, so that the checks see it', await page.locator('.call-number .pencil-asterisk').isVisible())
  await checkSwipe(page, check, shot, finger)
  await page.getByRole('navigation', { name: 'Cards in this drawer' }).getByRole('button', { name: /Oil the wooden/ }).click()
  await shot('long-front')
  const lines = await checkFront(page, check)
  if (phone) check('the long see-also wraps, so that the checks see it', lines > 1)
  await checkTouchAreas(page, check)
  const scrolled = await page.locator('.card-text').evaluate((text) => { text.scrollTop = 300; return text.scrollTop })
  check('the long text scrolls, so that the next check sees it', scrolled === 300)
  const { text, stamp } = await frontParts(page)
  check('the DO NOW stamp stays in view when the text scrolls', stamp.top >= text.top && stamp.bottom <= text.bottom)
  await drawer('Open')
  await page.getByRole('combobox', { name: 'Priority' }).selectOption('Medium')
  await page.getByText('Priority set to Medium.').waitFor()
  await shot('slip')
  // It would lie over what comes next.
  await gone(page.getByText('Priority set to Medium.'))
  await button('Turn').click()
  await page.getByRole('list', { name: 'Pencil notes' }).waitFor()
  await shot('back')
  // Here, because Front is the longest label.
  if (phone) await checkBottomBar(page, check)
  if (phone) await checkBarAtScreenEdge(steps)
  if (phone) await checkPull(steps)
  await button('Next continuation card').click()
  await shot('continuation-card')
  await button('Front').click()
  await file()
  if (phone) {
    await shot('file-sheet')
    await button('Close').click()
    for (const opens of ['File', 'Cabinets and log out']) await checkSheetSlidesUp(button(opens), check)
    await file()
    await button('Close').click()
    await checkSlipOnSheet(steps)
    await button('Close').click()
  }
  await checkFind(steps)
  await file()
  await button(phone ? 'Retype card' : 'Retype title & description').click()
  await page.getByRole('textbox', { name: 'Description' }).waitFor()
  await shot('retype')
  await checkSlipAboveKeyboard(steps)
  await button('Cancel').click()
  fake.fail('PUT', /\/buckets\/\d+\/tasks$/, 412)
  await file()
  await button('Doing').click()
  await page.getByRole('alert').waitFor()
  await shot('error-slip')
  await drawer('Doing')
  await shot('empty-drawer')
  if (phone) {
    await button('Cabinets and log out').click()
    await shot('cabinet-sheet')
    await button('Garden').click()
    await page.getByRole('heading', { level: 1, name: 'Garden' }).waitFor()
    await page.getByRole('navigation', { name: 'Drawers' }).getByRole('button', { name: /^Beds/ }).waitFor()
    check('the knob keeps the focus when another cabinet is opened', await button('Cabinets and log out').evaluate((knob) => knob === document.activeElement))
    await button('Cabinets and log out').click()
  }
  await button('Log out').click()
  await button('Log in').waitFor()
  await shot('login-card')
  fake.fail('GET', /^\/projects$/, 'network')
  await logIn()
  await button('Try again').waitFor()
  await shot('not-loaded')
}

/** Finds cards: looks at the Find sheet, also above an on-screen keyboard, and at the cabinet with only the found cards. Ends with all cards shown, at the first card of Open. */
async function checkFind({ page, button, drawer, shot, check, layout }) {
  const phone = layout === 'phone'
  if (phone) await button('File').click()
  await button('Find a card').click()
  const words = page.getByRole('textbox', { name: 'Card number or words' })
  check('the field for a card number has the focus at once', await words.evaluate((field) => field === document.activeElement))
  await words.fill('the')
  await shot('find-sheet')
  const small = await page.locator('.sheet').locator('button, input, select').evaluateAll((all) => all.filter((e) => e.offsetHeight < 44).map((e) => e.textContent))
  check(`everything in the Find sheet is large enough for a finger (not: ${small.join(', ')})`, small.length === 0)
  if (phone) {
    await showOnlyPart(page, 260, 300)
    const { top, bottom } = await words.evaluate((field) => field.getBoundingClientRect())
    const paper = await page.locator('.sheet-content').evaluate((paper) => paper.getBoundingClientRect().bottom)
    check('the Find sheet lies above the on-screen keyboard, with its field in view', top >= 260 && bottom <= 560 && Math.abs(paper - 560) < 1)
    await shot('find-sheet-above-keyboard')
    await showWholePage(page)
  }
  await page.getByRole('button', { name: /^Show \d+ cards$/ }).click()
  await shot('found')
  const line = page.locator('.found-line')
  const [box, above, below] = await Promise.all([line, page.locator('.drawers'), page.locator('.tabs')].map((l) => l.boundingBox()))
  check('the line of what was found is between the drawers and the tabs', box.y >= above.y + above.height && box.y + box.height <= below.y)
  await drawer('Doing')
  await shot('none-found')
  await button('Show all cards').click()
  await drawer('Open')
}

/** Opens a sheet and puts it away again; checks, frame by frame, that its paper comes up from below and never goes past its place. */
async function checkSheetSlidesUp(opens, check) {
  const tops = await opens.evaluate(async (opens) => {
    const tops = []
    const paperTop = () => document.querySelector('.sheet-content').getBoundingClientRect().top
    opens.click()
    // One frame first: the sheet is on the page only once React has drawn it.
    await new Promise(requestAnimationFrame)
    let done = false
    const moving = Promise.allSettled(document.getAnimations().map((a) => a.finished)).then(() => { done = true })
    while (!done) {
      tops.push(paperTop())
      await new Promise(requestAnimationFrame)
    }
    await moving
    tops.push(paperTop())
    document.querySelector('.sheet .btn-plain').click()
    return tops
  })
  const place = tops.at(-1)
  check('a sheet comes up from below', tops[0] > place + 50)
  check('a sheet never goes past its place', tops.every((top) => top >= place - 1))
}

/** Checks that a slip lies at the top, on the File sheet opened while the change was saved, which stays open. */
async function checkSlipOnSheet({ page, button, shot, gone, check, fake }) {
  fake.delay('PATCH', /^\/tasks\/\d+$/)
  await page.getByRole('combobox', { name: 'Priority' }).selectOption('High')
  await button('File').click()
  fake.release()
  const slip = page.getByRole('dialog').getByText('Priority set to High.')
  await slip.waitFor()
  await shot('slip-on-sheet')
  const { onTop, top, sheetTop } = await slip.evaluate((slip) => {
    const { left, top, width, height } = slip.getBoundingClientRect()
    // Taps go through a slip, so it has to take one for a moment to be found.
    slip.style.pointerEvents = 'auto'
    const onTop = document.elementFromPoint(left + width / 2, top + height / 2) === slip
    slip.style.pointerEvents = ''
    return { onTop, top, sheetTop: document.querySelector('.sheet-content').getBoundingClientRect().top }
  })
  check('the slip lies on top of the sheet and its shade', onTop)
  check('the slip is at the top of the screen', top >= 0 && top <= 12 && top < sheetTop)
  await gone(slip)
}

/** Tells the page what an iPhone reports with its on-screen keyboard open: pushed up by `offsetTop`, `height` of it left to see. */
const showOnlyPart = (page, offsetTop, height) => page.evaluate(([offsetTop, height]) => {
  Object.defineProperties(window.visualViewport, { offsetTop: { value: offsetTop, configurable: true }, height: { value: height, configurable: true } })
  window.visualViewport.dispatchEvent(new Event('resize'))
}, [offsetTop, height])

/** The keyboard is put away again. */
const showWholePage = (page) => page.evaluate(() => {
  delete window.visualViewport.offsetTop
  delete window.visualViewport.height
  window.visualViewport.dispatchEvent(new Event('resize'))
})

/**
 * Checks that an error slip lies in the part of the screen that the on-screen keyboard leaves. Chrome has no such keyboard here, so
 * the page is told what an iPhone would report: the page pushed up by 260 px, 300 px of it left to see. Only a real iPhone shows whether it does.
 */
async function checkSlipAboveKeyboard({ page, button, shot, gone, check, layout }) {
  const phone = layout === 'phone'
  const [visibleTop, visibleBottom] = [260, 560]
  await showOnlyPart(page, visibleTop, visibleBottom - visibleTop)
  await page.getByRole('textbox', { name: 'Title' }).fill('')
  await button('Save card').click()
  const slip = page.getByRole('alert')
  await slip.waitFor()
  await shot('slip-above-keyboard')
  const { top, bottom } = await slip.evaluate((slip) => { const { top, bottom } = slip.getBoundingClientRect(); return { top, bottom } })
  check('the slip lies in the part of the screen that the keyboard leaves', top >= visibleTop && bottom <= visibleBottom)
  check('it lies at the top of that part on the iPhone, otherwise at its bottom', phone ? top <= visibleTop + 12 : bottom >= visibleBottom - 30)
  await showWholePage(page)
  const back = await slip.evaluate((slip) => { const { top, bottom } = slip.getBoundingClientRect(); return { top, fromBottom: window.innerHeight - bottom } })
  check('the slip is back at its usual place once the keyboard is put away', phone ? back.top >= 0 && back.top <= 12 : back.fromBottom === 24)
  // It would lie over what comes next.
  await gone(slip)
}

/** Checks that the bottom bar's labels fit, its buttons are large enough and the knob's stars lie well on it, also on the narrowest iPhone. */
async function checkBottomBar(page, check) {
  const size = page.viewportSize()
  for (const width of [size.width, 320]) {
    await page.setViewportSize({ ...size, width })
    const wrong = await page.locator('.bottom-bar button').evaluateAll((buttons) => buttons
      .filter((b) => b.scrollWidth > b.clientWidth || b.offsetWidth < 44 || b.offsetHeight < 44)
      .map((b) => b.getAttribute('aria-label') ?? b.textContent))
    const stars = await page.locator('.knob').evaluate((knob) => {
      const middle = (box) => [box.left + box.width / 2, box.top + box.height / 2]
      const round = knob.getBoundingClientRect()
      const [x, y] = middle(round)
      return [...knob.querySelectorAll('.star')].map((star) => {
        const box = star.getBoundingClientRect()
        const [starX, starY] = middle(box)
        return { fromEdge: round.width / 2 - Math.hypot(starX - x, starY - y) - box.width / 2, x: (starX - x) / round.width }
      })
    })
    // The rim is 4 px: the border and the shadow inside it.
    check(`the knob's stars lie on its dome, clear of its rim, at ${width} px`, stars.length === 9 && stars.every(({ fromEdge }) => fromEdge > 4))
    // From Denebola's to Epsilon's middle in StarsOfLeo.tsx, each with its lip, as shares of the knob's width from its middle.
    const [left, right] = [Math.min(...stars.map((s) => s.x)), Math.max(...stars.map((s) => s.x))]
    check(`the knob's stars take up the same share of it at ${width} px as at any other (not: ${left.toFixed(2)} to ${right.toFixed(2)})`, Math.abs(left + 0.32) < 0.02 && Math.abs(right - 0.32) < 0.02)
    check(`the bottom bar's buttons are large enough for a finger and their labels at ${width} px (not: ${wrong.join(', ')})`, wrong.length === 0)
  }
  await page.setViewportSize(size)
}

/**
 * Pulls the page down to read again, as in the home-screen app, with touches that the browser itself handles: only so does it show
 * whether it scrolls, swipes or taps instead. Starts and ends on the back of the first card.
 */
async function checkPull({ page, drawer, shot, shotAt, touch, slide, homeScreen, check, fake }) {
  await homeScreen(true)
  const line = page.locator('.pull-line')
  const top = () => page.locator('.drawers').evaluate((drawers) => drawers.getBoundingClientRect().top)
  const reads = () => fake.requests.filter((r) => r.path.endsWith('/projects')).length
  const middle = async (locator) => { const { x, y, width, height } = await locator.boundingBox(); return [x + width / 2, y + height / 2] }

  await drawer('Open')
  await page.getByRole('navigation', { name: 'Cards in this drawer' }).getByRole('button', { name: /Oil the wooden/ }).click()
  const text = page.locator('.on-view .card-text')
  const [before, place] = [reads(), await top()]
  await text.evaluate((text) => { text.scrollTop = 200 })
  await touch.down(200, 400)
  await touch.drag(200, 500)
  check('a finger on a text that is scrolled down scrolls it, and pulls nothing', await line.count() === 0 && await text.evaluate((text) => text.scrollTop) < 200)
  await touch.up()
  await text.evaluate((text) => { text.scrollTop = 0 })

  await touch.down(200, 400)
  await touch.drag(200, 450)
  await shot('pull')
  await touch.up()
  await line.waitFor({ state: 'detached' })
  fake.delay('GET', /^\/projects$/)
  const [x, y] = await middle(page.getByRole('navigation', { name: 'Drawers' }).getByRole('button', { name: /^Doing/ }))
  await touch.down(x, y)
  await touch.drag(x, y + 250)
  await page.getByText('Let go to read again').waitFor()
  await shot('pull-far-enough')
  check('the page follows the finger, but not all the way', await top() > place + 64 && await top() < place + 200)
  check('the page itself stays put, so that nothing scrolls', await page.evaluate(() => scrollY === 0 && document.documentElement.scrollHeight === innerHeight))
  await touch.up()
  await page.getByText('Reading the drawers…').waitFor()
  await shot('reading-again')
  check('the page stays down a little until it is read', Math.abs(await top() - place - 56) < 1)
  const box = await line.boundingBox()
  check('the typed line is above the drawer fronts', box.y >= 0 && box.y + box.height <= await top() + 1)
  fake.release()
  await line.waitFor({ state: 'detached' })
  const knob = page.locator('.knob.sunlit')
  await knob.waitFor()
  await shotAt('sunlight', 700)
  check('sunlight on the knob changes nothing about its size', await page.locator('.knob').evaluate((knob) => knob.offsetWidth === 52 && knob.scrollWidth <= knob.clientWidth))
  await knob.waitFor({ state: 'detached' })
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)))
  check('then it is back in its place', await top() === place)
  check('one pull read once, and did not open the drawer under the finger', reads() === before + 1 && await page.getByText('Oil the wooden cutting boards.').first().isVisible())
  // Vikunja answers at once here, which must not make the page jerk up.
  await touch.down(200, 400)
  await touch.drag(200, 600)
  const way = await slide('.drawers', () => touch.up(), () => line.waitFor({ state: 'detached' }))
  // Over 50 ms at a time, as single frames come unevenly.
  const speeds = way.flatMap((from) => { const to = way.find((w) => w.at >= from.at + 50); return to ? [(from.top - to.top) / (to.at - from.at)] : [] })
  check(`after a pull the page slides back calmly (not: ${Math.max(...speeds).toFixed(2)} px/ms)`, Math.max(...speeds) < 0.7)
  const resting = way.filter((w) => Math.abs(w.top - place - 56) < 1)
  check('and rests on the way while the line can be read', resting.length > 0 && resting.at(-1).at - resting[0].at > 200)
  check('it never goes further up before it has rested', way.filter((w) => w.at < resting.at(-1)?.at).every((w) => w.top > place + 55))
  await homeScreen(false)
  await drawer('Open')
  await page.getByRole('button', { name: 'Turn', exact: true }).click()
  await page.getByRole('list', { name: 'Pencil notes' }).waitFor()
}

/**
 * Checks how far above the edge the bottom bar ends, with the strips an iPhone keeps for its status bar and home indicator, and that
 * only then the arrows' lower outer corners follow the screen's.
 */
async function checkBarAtScreenEdge({ page, shot, safeAreas, check }) {
  // Each button's corners, clockwise from the upper left.
  const corners = () => page.locator('.bottom-bar .btn').evaluateAll((buttons) => buttons.map((b) => {
    const { borderTopLeftRadius, borderTopRightRadius, borderBottomRightRadius, borderBottomLeftRadius } = getComputedStyle(b)
    return [borderTopLeftRadius, borderTopRightRadius, borderBottomRightRadius, borderBottomLeftRadius].map(parseFloat).join(' ')
  }).join(', '))
  const usual = '6 6 6 6'
  const without = await corners()
  check(`without a home indicator all corners in the bottom bar are the usual ones (not: ${without})`, without === [usual, usual, usual, usual].join(', '))
  await safeAreas({ top: 59, bottom: 34 })
  await shot('bar-above-home-indicator')
  const withStrip = await corners()
  check(`above the home indicator the arrows' lower outer corners follow the screen's (not: ${withStrip})`, withStrip === ['6 6 6 38', usual, usual, '6 6 38 6'].join(', '))
  const { below, above } = await page.evaluate(() => ({
    below: window.innerHeight - document.querySelector('.bottom-bar').getBoundingClientRect().bottom,
    above: document.querySelector('.drawers').getBoundingClientRect().top,
  }))
  check('the page keeps clear of the status bar, so that the next check sees the strips', above >= 59)
  check(`the bottom bar ends 18 px above the edge (not: ${below})`, below === 18)
  await safeAreas({ top: 0, bottom: 0 })
  check('the strips are gone again', await page.locator('.drawers').evaluate((drawers) => drawers.getBoundingClientRect().top) === 4)
}

/** Where the parts of the front on view are. Tests run without a layout, so only a browser can tell. */
function frontParts(page) {
  return page.evaluate(() => {
    const at = (selector) => document.querySelector(selector).getBoundingClientRect()
    /** Where the letters are, without the room above and below them in their line. */
    const letters = (selector) => {
      const texts = document.createTreeWalker(document.querySelector(selector), NodeFilter.SHOW_TEXT)
      const lines = []
      while (texts.nextNode()) {
        // The pencil asterisk hangs beside the line, a little higher or lower.
        if (texts.currentNode.parentElement.closest('.pencil-asterisk')) continue
        const range = document.createRange()
        range.selectNodeContents(texts.currentNode)
        lines.push(...range.getClientRects())
      }
      return { top: Math.min(...lines.map((r) => r.top)), bottom: Math.max(...lines.map((r) => r.bottom)), lines: new Set(lines.map((r) => Math.round(r.top))).size }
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
      seeAlso: letters('.see-also'), title: letters('.card-title'), redLine: drawn('.card-head', '::after'), priorityFrame: drawn('.priority-frame', '::before'),
      topLineRight: at('.card-top').right, priorityRight: at('.priority-frame').right, callNumberLines: letters('.call-number').lines,
      asteriskRight: document.querySelector('.call-number .pencil-asterisk')?.getBoundingClientRect().right ?? null, priorityLeft: at('.priority').left,
    }
  })
}

/** Drags the card on view aside, with a longer one behind it, and lets it spring back. */
async function checkSwipe(page, check, shot, finger) {
  const bottom = () => page.locator('.on-view').evaluate((card) => card.getBoundingClientRect().bottom)
  const before = await bottom()
  await finger('down', 300)
  await finger('move', 180)
  await shot('swipe')
  check('the card behind is cut to the height of the card on view', await page.locator('.lies-behind').evaluate((behind) => behind.getBoundingClientRect().bottom) === before && await bottom() === before)
  await finger('move', 260)
  await finger('up', 260)
  await page.locator('.lies-behind').waitFor({ state: 'detached' })
}

/** Checks that a tap on a number in the see-also, or on the priority, reaches it and not a larger touch area beside it. */
async function checkTouchAreas(page, check) {
  const { missed, dead } = await page.evaluate(() => {
    const hits = (element, x, y) => element.contains(document.elementFromPoint(x, y))
    const missed = []
    const dead = []
    for (const number of document.querySelectorAll('.related')) {
      for (const { left, right, top, bottom } of number.querySelector('span').getClientRects()) {
        const [x, y] = [(left + right) / 2, (top + bottom) / 2]
        if (![[left + 1, y], [right - 1, y], [x, top + 2], [x, bottom - 2]].every(([x, y]) => hits(number, x, y))) missed.push(number.textContent)
        // Where the line wraps, the room beside a number can belong to one in the next line or to the priority above.
        if ([left - 3, right + 3].some((x) => !document.elementFromPoint(x, y)?.closest('.related, .priority'))) dead.push(number.textContent)
      }
    }
    const { left, right, top, bottom } = document.querySelector('.priority-select').getBoundingClientRect()
    for (const y of [top + 11, (top + bottom) / 2, bottom - 12]) if (!hits(document.querySelector('.priority-select'), (left + right) / 2, y)) missed.push('Priority')
    return { missed, dead }
  })
  check(`every number and the priority take their own taps (not: ${missed.join(', ')})`, missed.length === 0)
  check(`a tap just beside a number isn't lost (not: ${dead.join(', ')})`, dead.length === 0)
}

/** Checks the front of a DO NOW card, not scrolled; resolves to how many lines its see-also takes. */
async function checkFront(page, check) {
  const { stampPlace, titleLine, seeAlso, title, redLine, priorityFrame, topLineRight, priorityRight, callNumberLines, asteriskRight, priorityLeft } = await frontParts(page)
  check('the red line is between the see-also and the title', seeAlso.bottom <= redLine.top && redLine.bottom <= title.top)
  check('the priority frame stays clear of the see-also', priorityFrame.bottom <= seeAlso.top)
  check('the priority frame ends at the right margin', Math.abs(topLineRight - priorityRight) <= 1)
  check('the call number stays on one line', callNumberLines === 1)
  check('the pencil asterisk stays clear of the priority', asteriskRight === null || asteriskRight <= priorityLeft)
  check('the DO NOW stamp is measured from the title', Math.abs(stampPlace.top - titleLine.top) <= 1)
  return seeAlso.lines
}

const root = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const arg = args[0]
const measure = args.includes('--measure')
if (measure && arg !== '--serve-lan') throw new Error('--measure needs --serve-lan: the panel is for a real phone.')
// Otherwise the dev server would pass calls on to a real Vikunja.
delete process.env.VIKUNJA_URL

let fake
let config
/** Answers the API and the configuration in place of Vikunja and the proxy; everything else is Vite's. */
const fakeVikunja = {
  name: 'fake-vikunja',
  configureServer: answerInItsPlace,
  configurePreviewServer: answerInItsPlace,
}

function answerInItsPlace(server) {
  server.middlewares.use((req, res, next) => {
    if (req.url.startsWith('/catalogue-config.json')) return res.setHeader('Content-Type', 'application/json').end(JSON.stringify(config))
    if (!req.url.startsWith('/api/')) return next()
    answer(req, res).catch(next)
  })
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

// Each layout in a process of its own, with a server and a fake of its own.
if (!only && !arg?.startsWith('--serve')) {
  const runs = await Promise.all(Object.keys(LAYOUTS).map((layout) => new Promise((resolve) => {
    const run = spawn(process.execPath, [fileURLToPath(import.meta.url), ...args], { env: { ...process.env, LAYOUT: layout } })
    let output = ''
    for (const stream of [run.stdout, run.stderr]) stream.on('data', (text) => { output += text })
    run.on('close', (code) => resolve({ output, code }))
  })))
  for (const { output } of runs) console.log(output.trimEnd())
  process.exit(runs.every(({ code }) => code === 0) ? 0 : 1)
}

/** Puts the panel into the page, for `--measure`. */
const measurePanel = {
  name: 'measure-panel',
  transformIndexHtml: async () => [{ tag: 'script', children: await readFile(join(root, 'scripts/measure-panel.js'), 'utf8'), injectTo: 'body' }],
}

// Two at once mustn't write into the same cache.
const cacheDir = join(root, 'node_modules/.vite', `look-${only ?? 'serve'}`)
const server = await createServer({ root, cacheDir, plugins: [fakeVikunja], logLevel: 'error', server: { host: '127.0.0.1', port: 5199 } })
fake = (await server.ssrLoadModule('/src/test/fakeVikunja.ts')).fake
config = seed(fake)
// Not for the phone: it gets the built app, and this one could take its port.
if (arg !== '--serve-lan') await server.listen()
const address = server.resolvedUrls?.local[0]

if (arg === '--serve-lan') {
  const outDir = await mkdtemp(join(tmpdir(), 'card-catalogue-built-'))
  await build({ root, plugins: measure ? [measurePanel] : [], logLevel: 'error', build: { outDir, emptyOutDir: true } })
  const built = await preview({ root, plugins: [fakeVikunja], logLevel: 'error', build: { outDir }, preview: { host: true, port: 5200, strictPort: true } })
  console.log(`${built.resolvedUrls.network.join('  ')}  (ada / correct horse; Ctrl+C stops it)`)
} else if (arg === '--serve') {
  console.log(`${address}  (ada / correct horse; Ctrl+C stops it)`)
} else {
  process.exitCode = await look(arg ? (await import(pathToFileURL(resolve(arg)))).default : tour, only)
  await server.close()
}

/** Runs the steps in the layout asked for; resolves to the exit code. */
async function look(steps, layout) {
  const folder = await mkdtemp(join(tmpdir(), 'card-catalogue-look-'))
  const problems = []
  const pictures = []
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const problem = (text) => problems.push(`${layout}: ${text}`)
    config = seed(fake)
    const page = await (await browser.newContext(LAYOUTS[layout])).newPage()
    page.setDefaultTimeout(8000)
    await page.clock.install()
    // Chrome can't be told here to act as if opened from the home screen, so the page's own question is answered.
    await page.addInitScript(() => {
      const askBrowser = window.matchMedia.bind(window)
      const lists = new Set()
      let on = false
      window.matchMedia = (query) => {
        if (query !== '(display-mode: standalone)') return askBrowser(query)
        const list = Object.defineProperty(new EventTarget(), 'matches', { get: () => on })
        lists.add(list)
        return list
      }
      window.openedFromHomeScreen = (now) => {
        on = now
        for (const list of lists) list.dispatchEvent(new Event('change'))
      }
    })
    const chrome = await page.context().newCDPSession(page)
    page.on('pageerror', (error) => problem(`error in the page: ${error.message}`))
    const button = (name) => page.getByRole('button', { name, exact: true })
    const picture = async (name) => {
      const file = `${layout}-${pictures.length + 1}-${name}`
      await page.screenshot({ path: join(folder, `${file}.png`) })
      pictures.push(file)
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      if (over > 0) problem(`“${name}” is ${over} px wider than the screen`)
    }
    const shot = async (name) => {
      await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)))
      await picture(name)
    }
    const shotAt = async (name, ms) => {
      const moving = await page.evaluate((ms) => {
        window.paused = document.getAnimations()
        for (const animation of window.paused) { animation.pause(); animation.currentTime = ms }
        return window.paused.length
      }, ms)
      if (!moving) problem(`“${name}”: nothing is moving any more`)
      await picture(name)
      await page.evaluate(() => window.paused.forEach((animation) => animation.play()))
    }
    const finger = (type, clientX) => page.evaluate(([type, clientX]) => {
      const card = document.querySelector('.card-stack > .on-view .card-face:not([inert] *)')
      // The browser knows no such finger, so it would refuse to give it to the card.
      card.setPointerCapture = () => {}
      card.dispatchEvent(new PointerEvent(`pointer${type}`, { bubbles: true, pointerId: 5, pointerType: 'touch', isPrimary: true, clientX, clientY: 400 }))
    }, [type, clientX])
    const homeScreen = async (on) => {
      await page.evaluate((on) => window.openedFromHomeScreen(on), on)
      // Fails if the app takes no notice, so that no check passes for want of it.
      await page.locator(on ? '.page.home-screen' : '.page:not(.home-screen)').waitFor()
    }
    const safeAreas = ({ top, bottom }) => chrome.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom } })
    const send = (type, touchPoints) => chrome.send('Input.dispatchTouchEvent', { type, touchPoints })
    let at = null
    const touch = {
      async down(x, y) { at = { x, y }; await send('touchStart', [at]) },
      async drag(x, y) {
        const from = at
        for (let part = 1; part <= 10; part++) {
          at = { x: from.x + ((x - from.x) * part) / 10, y: from.y + ((y - from.y) * part) / 10 }
          await send('touchMove', [at])
        }
      },
      async up() { at = null; await send('touchEnd', []) },
    }
    const slide = async (selector, act, until) => {
      await page.evaluate((selector) => {
        const element = document.querySelector(selector)
        const way = []
        let over = false
        const note = () => {
          way.push({ at: performance.now(), top: element.getBoundingClientRect().top })
          if (!over) requestAnimationFrame(note)
        }
        note()
        window.slideOver = () => { over = true; return way }
      }, selector)
      await act()
      await until()
      return page.evaluate(() => window.slideOver())
    }
    const gone = async (slip) => {
      // As long as an error slip shows (`ERROR_MS` in `changes.ts`).
      await page.clock.fastForward(6000)
      await slip.waitFor({ state: 'detached' })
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
      await steps({ page, logIn, button, drawer, shot, shotAt, finger, touch, slide, homeScreen, safeAreas, gone, check, fake, layout })
    } catch (error) {
      await shot('stopped-here').catch(() => {})
      problem(`stopped: ${error.stack.split('\n').filter((line) => !line.includes('node_modules')).join('\n')}`)
    }
    for (const violation of fake.takeViolations()) problem(`forbidden call: ${violation}`)
    await page.context().close()
  } finally {
    await browser.close()
  }
  console.log(`Screenshots (.png) in ${folder}:\n${pictures.join('  ')}`)
  console.log(problems.length ? `\nProblems:\n${problems.join('\n')}` : '\nNo problems found.')
  return problems.length ? 1 : 0
}
