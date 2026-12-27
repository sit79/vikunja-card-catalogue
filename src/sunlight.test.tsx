import { readFileSync } from 'node:fs'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'
import { allowMotion, onHomeScreen, reduceMotion } from './test/media'

const button = (name: string) => screen.getByRole('button', { name })
const knob = () => button('Cabinets and log out')
const sunlit = () => document.querySelector('.knob.sunlit') !== null
/** Lets time pass without waiting for it. */
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** Longer than it takes until sunlight that is due hits the knob. */
const AMPLE = 700

const sunlight = () => waitFor(() => expect(sunlit()).toBe(true))
const sunlightOver = async () => {
  await wait(1700)
  expect(sunlit()).toBe(false)
}

const OIL = 'Oil the cutting boards.'

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  // The real styles, to see what they make move.
  document.head.append(Object.assign(document.createElement('style'), { textContent: readFileSync('src/styles.css', 'utf8') }))
  onHomeScreen()
  allowMotion()
  fake.clearProjects()
  fake.addProject({ title: 'Board', buckets: [{ title: 'Open', tasks: [{ title: OIL, comments: [{ comment: '<p>use walnut oil</p>', created: '2026-05-10T12:00:00Z' }] }, 'Mulch the roses.'] }] })
  fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds', tasks: ['Prune the hedge.'] }] })
})

afterEach(() => {
  vi.useRealTimers()
  document.head.replaceChildren()
})

/** The app just after logging in, at the first card. */
async function openCatalogue() {
  const app = render(<App />)
  const user = await logIn()
  await screen.findByRole('article')
  return { user, app }
}

/** Pulls the page down far enough and lets go. */
function pull() {
  const card = screen.getByRole('article')
  const at = (y: number) => ({ touches: [{ identifier: 1, clientX: 100, clientY: y }] })
  fireEvent.touchStart(card, at(100))
  for (const y of [110, 160, 300]) fireEvent.touchMove(card, at(y))
  fireEvent.touchEnd(card, { touches: [] })
}

describe('sunlight hits the knob', () => {
  test('once after logging in, when the first card is there', async () => {
    render(<App />)
    fake.delay('GET', /^\/projects$/)
    await logIn()
    await waitFor(() => expect(knob()).toBeInTheDocument())
    await wait(AMPLE)
    expect(sunlit()).toBe(false)

    act(() => fake.release())
    await screen.findByRole('article')
    await sunlight()
    expect(getComputedStyle(knob().querySelector('.beam')!).animation).toContain('beam')
    expect(knob().querySelectorAll('.glint')).toHaveLength(9)
    expect(knob()).toHaveAccessibleName('Cabinets and log out')
    await sunlightOver()
    await wait(AMPLE)
    expect(sunlit()).toBe(false)
  })

  test('when the app is opened by a user who is still logged in', async () => {
    const { app } = await openCatalogue()
    app.unmount()
    render(<App />)
    await screen.findByRole('article')
    await sunlight()
  })

  test('without any card, too', async () => {
    fake.clearProjects()
    render(<App />)
    await logIn()
    await screen.findByText(/You have no cabinets yet/)
    await sunlight()
  })

  test('after reading again, once the page has slid back', async () => {
    await openCatalogue()
    await sunlight()
    await sunlightOver()
    pull()
    expect(screen.getByRole('status')).toHaveTextContent('Reading the drawers…')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Priority' })).toBeEnabled())
    // Vikunja has answered, but the page stays down for a moment, and then slides.
    await wait(450)
    expect(document.querySelector('.reading-again')).not.toBeNull()
    expect(sunlit()).toBe(false)
    await waitFor(() => expect(document.querySelector('.reading-again')).toBeNull())
    await wait(300)
    expect(sunlit()).toBe(false)
    await sunlight()
    await sunlightOver()
  })
})

describe('no sunlight', () => {
  test('when reading again failed', async () => {
    await openCatalogue()
    await sunlight()
    await sunlightOver()
    fake.fail('GET', /^\/projects$/, 'network')
    pull()
    await screen.findByRole('alert')
    await waitFor(() => expect(document.querySelector('.reading-again')).toBeNull())
    await wait(AMPLE)
    expect(sunlit()).toBe(false)
  })

  test('when the page is pulled down before it came, and that reading fails', async () => {
    await openCatalogue()
    expect(sunlit()).toBe(false)
    fake.fail('GET', /^\/projects$/, 'network')
    pull()
    await screen.findByRole('alert')
    await waitFor(() => expect(document.querySelector('.reading-again')).toBeNull())
    await wait(AMPLE)
    expect(sunlit()).toBe(false)
  })

  test('when the catalogue couldn’t be loaded, but once trying again worked', async () => {
    fake.fail('GET', /^\/projects$/, 'network')
    render(<App />)
    await logIn()
    const tryAgain = await screen.findByRole('button', { name: 'Try again' })
    await wait(AMPLE)
    expect(sunlit()).toBe(false)
    fake.stopFailing()
    fireEvent.click(tryAgain)
    await screen.findByRole('article')
    await sunlight()
  })

  test('when another cabinet is opened', async () => {
    const { user } = await openCatalogue()
    await sunlight()
    await sunlightOver()
    await user.click(knob())
    await user.click(button('Garden'))
    await waitFor(() => expect(screen.getByRole('article')).toHaveTextContent('Prune the hedge.'))
    await wait(AMPLE)
    expect(sunlit()).toBe(false)
  })

  test('with Reduce Motion', async () => {
    reduceMotion()
    await openCatalogue()
    await wait(AMPLE)
    expect(sunlit()).toBe(false)
  })

  test.each(['File', 'Cabinets and log out'])('any more once the sheet of “%s” is opened, nor when it is closed', async (opens) => {
    const { user } = await openCatalogue()
    await sunlight()
    await user.click(button(opens))
    expect(sunlit()).toBe(false)
    await user.click(button('Close'))
    await wait(AMPLE)
    expect(sunlit()).toBe(false)
  })

  test('later if a sheet was open when it was due', async () => {
    const { user } = await openCatalogue()
    await user.click(button('File'))
    await wait(AMPLE)
    await user.click(button('Close'))
    await wait(AMPLE)
    expect(sunlit()).toBe(false)
  })

  test('any more after a pencil note was in the typewriter', async () => {
    const { user } = await openCatalogue()
    await sunlight()
    await user.click(button('Turn'))
    await user.click(await screen.findByRole('button', { name: /^Edit/ }))
    await user.click(button('Cancel'))
    expect(knob()).toBeInTheDocument()
    expect(sunlit()).toBe(false)
  })

  test('any more when a related card leads to another cabinet', async () => {
    fake.relate(OIL, 'related', 'Prune the hedge.')
    const { user } = await openCatalogue()
    await sunlight()
    await user.click(screen.getByRole('button', { name: /Prune the hedge|Garden/ }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Garden' })).toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('article')).toHaveTextContent('Prune the hedge.'))
    expect(sunlit()).toBe(false)
  })
})
