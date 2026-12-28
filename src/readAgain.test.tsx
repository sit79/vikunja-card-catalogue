import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn as logInAsAda } from './test/logIn'
import { allowMotion, onHomeScreen, onItsSide, onPhone, resetMedia } from './test/media'

const card = () => screen.getByRole('article')
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const drawer = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Drawers' })).getByRole('button', { name })
const where = () => screen.getByTestId('where').textContent
const page = () => document.querySelector<HTMLElement>('.page')!

const OIL = 'Oil the cutting boards.'
const CABLES = 'Sort the old cables.'
const MONSTERA = 'Repot the monstera.'

beforeEach(() => {
  onHomeScreen()
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Inbox', tasks: ['Call the plumber.'] },
      { title: 'Open', tasks: [OIL, { title: CABLES, comments: [{ comment: '<p>under the desk</p>', created: '2026-05-01T12:00:00Z' }] }, MONSTERA] },
      { title: 'Doing' },
    ],
  })
  fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds', tasks: ['Mulch the roses.'] }] })
})

/** Somebody files the card into another drawer in Vikunja itself. */
function moveInVikunja(title: string, drawer: string) {
  fake.task(title).bucket_id = fake.buckets.find((b) => b.title === drawer)!.id
}

/** The app in the Open drawer, at the card with this title. */
async function openAt(title = CABLES) {
  render(<App />)
  const user = await logInAsAda()
  await screen.findByRole('article')
  await user.click(drawer(/^Open/))
  while (!card().textContent!.includes(title)) await user.click(button('Next card'))
  return user
}

const touch = (x: number, y: number) => [{ identifier: 1, clientX: x, clientY: y }]
/** A finger goes down on `on` and moves by `dx` and `dy`, a little at a time, without being lifted. */
function drag(on: Element, dy: number, dx = 0) {
  fireEvent.touchStart(on, { touches: touch(100, 100) })
  for (const part of [0.05, 0.2, 0.6, 1]) fireEvent.touchMove(on, { touches: touch(100 + dx * part, 100 + dy * part) })
}
const letGo = (on: Element) => fireEvent.touchEnd(on, { touches: [] })
function pull(on: Element) {
  drag(on, 200)
  letGo(on)
}
const FAR = 200
const readings = () => fake.requests.filter((r) => /\/projects$/.test(r.path)).length

/** A pull that is over: nothing is being read, and the controls work again. */
const readAgain = async () => {
  await waitFor(() => expect(screen.queryByText('Reading the drawers…')).not.toBeInTheDocument())
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Priority' })).toBeEnabled())
}

describe('pulling the page down', () => {
  test('says what letting go will do, then reads everything again at the same card, without a slip', async () => {
    await openAt()
    fake.task(CABLES).description = '<p>Keep the USB ones.</p>'
    fake.addProject({ title: 'Attic', buckets: [{ title: 'Boxes', tasks: [] }] })
    const [before, writes] = [readings(), fake.writes.length]

    drag(card(), 60)
    expect(screen.getByText('Pull to read again')).toBeInTheDocument()
    fireEvent.touchMove(card(), { touches: touch(100, 100 + FAR) })
    expect(screen.getByText('Let go to read again')).toBeInTheDocument()
    expect(readings()).toBe(before)
    fake.delay('GET', /^\/projects$/)
    letGo(card())

    expect(screen.getByRole('status')).toHaveTextContent('Reading the drawers…')
    expect(card()).toHaveTextContent(CABLES)
    expect(screen.getByRole('combobox', { name: 'Priority' })).toBeDisabled()
    fake.release()
    await readAgain()
    expect(card()).toHaveTextContent(CABLES)
    expect(card()).toHaveTextContent('Keep the USB ones.')
    expect(where()).toContain('Open drawer · Card 2 of 3')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(document.querySelector('.slip')).not.toBeInTheDocument()
    expect(readings()).toBe(before + 1)
    expect(fake.writes).toHaveLength(writes)
    // The new cabinet is offered too.
    fireEvent.click(button('Cabinets and log out'))
    expect(button('Attic')).toBeInTheDocument()
  })

  test('too short a pull reads nothing, and the page goes back', async () => {
    await openAt()
    const before = readings()
    drag(card(), 60)
    expect(page().style.getPropertyValue('--pulled')).not.toBe('')
    letGo(card())
    expect(screen.queryByText('Pull to read again')).not.toBeInTheDocument()
    expect(page().style.getPropertyValue('--pulled')).toBe('')
    expect(readings()).toBe(before)
  })

  test('a pull that is taken back or interrupted by a second finger reads nothing', async () => {
    await openAt()
    const before = readings()
    drag(card(), FAR)
    fireEvent.touchMove(card(), { touches: touch(100, 110) })
    letGo(card())
    drag(card(), FAR)
    fireEvent.touchStart(card(), { touches: [...touch(100, 300), { identifier: 2, clientX: 200, clientY: 300 }] })
    letGo(card())
    drag(card(), FAR)
    fireEvent.touchCancel(card(), { touches: [] })
    expect(screen.queryByText(/read again/)).not.toBeInTheDocument()
    expect(readings()).toBe(before)
  })

  test('starts on a drawer front too, which stays closed; not on the bottom bar', async () => {
    await openAt()
    const before = readings()
    drag(drawer(/^Doing/), FAR)
    // Not prevented, the browser would take it for a tap.
    expect(letGo(drawer(/^Doing/))).toBe(false)
    await readAgain()
    expect(readings()).toBe(before + 1)
    expect(where()).toContain('Open drawer')

    pull(button('Turn'))
    expect(readings()).toBe(before + 1)
  })

  test('on a card only when its text is at the top; otherwise the finger scrolls', async () => {
    await openAt()
    const before = readings()
    const text = screen.getByRole('group', { name: 'Card text' })
    text.scrollTop = 40
    pull(text.querySelector('.card-title')!)
    expect(readings()).toBe(before)

    text.scrollTop = 0
    fireEvent.touchStart(text, { touches: touch(100, 100) })
    // Upwards or sideways it is the browser's or the card's.
    expect(fireEvent.touchMove(text, { touches: touch(100, 60) })).toBe(true)
    expect(fireEvent.touchMove(text, { touches: touch(100, 400) })).toBe(true)
    letGo(text)
    drag(text, 60, FAR)
    letGo(text)
    expect(readings()).toBe(before)

    pull(text)
    await readAgain()
    expect(readings()).toBe(before + 1)
  })

  test('on the back it reads the pencil notes again, the back stays, and so does an unsaved one', async () => {
    const user = await openAt()
    await user.click(button('Turn'))
    await screen.findByText('under the desk')
    await user.type(screen.getByRole('textbox', { name: 'Add a pencil note' }), 'ask Grace')
    fake.task(CABLES).comments.push({ ...fake.task(CABLES).comments[0], id: 9999, comment: '<p>in the attic</p>' })
    // With the field in use, a finger moves the page over the keyboard.
    const before = readings()
    pull(card())
    expect(readings()).toBe(before)
    screen.getByRole<HTMLInputElement>('textbox', { name: 'Add a pencil note' }).blur()

    pull(card())
    expect(await screen.findByText('in the attic')).toBeInTheDocument()
    expect(card()).toHaveAccessibleName(/, back$/)
    expect(screen.getByRole('textbox', { name: 'Add a pencil note' })).toHaveValue('ask Grace')
  })

  test('goes on when what is under the finger disappears', async () => {
    const user = await openAt()
    fake.delay('GET', /\/comments$/)
    await user.click(button('Turn'))
    const under = screen.getByText('Reading the pencil notes…')
    drag(under, 60)
    fake.release()
    await screen.findByText('under the desk')
    expect(under).not.toBeInTheDocument()
    expect(screen.getByText('Pull to read again')).toBeInTheDocument()
    letGo(under)
    expect(screen.queryByText('Pull to read again')).not.toBeInTheDocument()
    expect(page().style.getPropertyValue('--pulled')).toBe('')
  })

  test('keeps the browser from scrolling from the first move on, and from tapping; a finger going up is left to it', async () => {
    await openAt()
    // `fireEvent` answers false when the app has kept the browser from acting on the event.
    const moveTo = (y: number) => fireEvent.touchMove(card(), { touches: touch(100, y) })
    fireEvent.touchStart(card(), { touches: touch(100, 100) })
    expect(moveTo(103)).toBe(false)
    expect(moveTo(150)).toBe(false)
    expect(moveTo(160)).toBe(false)
    expect(letGo(card())).toBe(false)

    fireEvent.touchStart(card(), { touches: touch(100, 100) })
    expect(moveTo(97)).toBe(true)
    expect(moveTo(50)).toBe(true)
    expect(letGo(card())).toBe(true)
  })

  test('is over when the browser scrolls already, or the iPhone is turned on its side', async () => {
    await openAt()
    const before = readings()
    fireEvent.touchStart(card(), { touches: touch(100, 100) })
    fireEvent.touchMove(card(), { touches: touch(100, 300), cancelable: false })
    letGo(card())
    expect(screen.queryByText('Reading the drawers…')).not.toBeInTheDocument()
    drag(card(), FAR)
    act(onItsSide)
    expect(screen.queryByText('Let go to read again')).not.toBeInTheDocument()
    letGo(card())
    expect(readings()).toBe(before)
  })

  test('with motion, the page rests a moment even if Vikunja answers at once, and the line goes away with it', async () => {
    await openAt()
    allowMotion()
    fake.task(CABLES).description = '<p>Keep the USB ones.</p>'
    pull(card())
    await waitFor(() => expect(card()).toHaveTextContent('Keep the USB ones.'))
    expect(page()).toHaveClass('reading-again')
    // Another pull has to wait until it is over.
    drag(card(), 60)
    expect(screen.queryByText('Pull to read again')).not.toBeInTheDocument()
    letGo(card())

    await waitFor(() => expect(page()).not.toHaveClass('reading-again'))
    const line = screen.getByText('Reading the drawers…')
    expect(line).toHaveAttribute('aria-hidden', 'true')
    await waitFor(() => expect(line).not.toBeInTheDocument())
  })

  test('a flick that is over before the page is drawn again leaves nothing behind', async () => {
    await openAt()
    allowMotion()
    const before = readings()
    const on = card()
    const send = (type: string, touches: object[]) => on.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches }))
    // Not with fireEvent, which draws the page after each.
    await act(async () => {
      send('touchstart', touch(100, 100))
      send('touchmove', touch(100, 100 + FAR))
      send('touchend', [])
    })
    expect(page().style.getPropertyValue('--pulled')).toBe('')
    await waitFor(() => expect(readings()).toBe(before + 1))
    await waitFor(() => expect(document.querySelector('.pull-line')).not.toBeInTheDocument())
  })

  test('a new pull takes the page up where it is sliding back', async () => {
    await openAt()
    allowMotion()
    drag(card(), 60)
    letGo(card())
    // jsdom has no layout: the line is as high as the page is still down.
    vi.spyOn(document.querySelector('.pull-line')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 393, 40))
    fireEvent.touchStart(card(), { touches: touch(100, 100) })
    fireEvent.touchMove(card(), { touches: touch(100, 111) })
    const pulledTo = parseFloat(page().style.getPropertyValue('--pulled'))
    expect(pulledTo).toBeGreaterThanOrEqual(40)
    expect(pulledTo).toBeLessThan(42)
    letGo(card())
  })

  test('works on an empty drawer', async () => {
    const user = await openAt()
    await user.click(drawer(/^Doing/))
    moveInVikunja('Call the plumber.', 'Doing')
    pull(screen.getByText('This drawer is empty.'))
    expect(await screen.findByRole('article')).toHaveTextContent('Call the plumber.')
    expect(where()).toContain('Doing drawer · Card 1 of 1')
  })

  test('works without any cabinets', async () => {
    fake.clearProjects()
    render(<App />)
    await logInAsAda()
    await screen.findByText(/You have no cabinets yet/)
    fake.addProject({ title: 'Attic', buckets: [{ title: 'Boxes', tasks: ['Look for the lamp.'] }] })
    pull(page())
    expect(await screen.findByRole('article')).toHaveTextContent('Look for the lamp.')
  })
})

describe('what is no longer where it was', () => {
  test('a card moved away makes room for the one that now lies in its place', async () => {
    await openAt(CABLES)
    moveInVikunja(CABLES, 'Doing')
    pull(card())
    await waitFor(() => expect(card()).toHaveTextContent(MONSTERA))
    expect(where()).toContain('Open drawer · Card 2 of 2')
  })

  test('the last card makes room for the one before', async () => {
    await openAt(MONSTERA)
    moveInVikunja(MONSTERA, 'Doing')
    pull(card())
    await waitFor(() => expect(card()).toHaveTextContent(CABLES))
    expect(where()).toContain('Open drawer · Card 2 of 2')
  })

  test('a cabinet that is gone gives way to the first one', async () => {
    await openAt()
    fake.projects.splice(fake.projects.findIndex((p) => p.title === 'Board'), 1)
    pull(card())
    await waitFor(() => expect(card()).toHaveTextContent('Mulch the roses.'))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Garden')
  })

  test('a drawer that is gone gives way to the first one', async () => {
    await openAt()
    fake.buckets = fake.buckets.filter((b) => b.title !== 'Open')
    pull(card())
    await waitFor(() => expect(card()).toHaveTextContent('Call the plumber.'))
    expect(where()).toContain('Inbox drawer')
  })
})

describe('until Vikunja has answered, or when it doesn’t', () => {
  test.each([['the cabinets', /^\/projects$/], ['the drawers', /\/buckets\/tasks$/]])('for %s, an error slip says why and everything stays', async (_, path) => {
    await openAt()
    fake.fail('GET', path, 'network')
    fake.task(CABLES).title = 'Changed meanwhile.'
    pull(card())
    expect(await screen.findByRole('alert')).toHaveTextContent('Drawers not read again: Vikunja can’t be reached.')
    expect(card()).toHaveTextContent(CABLES)
    await readAgain()
  })

  test('refused, the slip speaks of opening the cabinet', async () => {
    await openAt()
    fake.fail('GET', /\/buckets\/tasks$/, 403)
    pull(card())
    expect(await screen.findByRole('alert')).toHaveTextContent('Drawers not read again: you don’t have permission to open this cabinet.')
  })

  test('another cabinet whose drawers can’t be listed stays in the File sheet', async () => {
    const user = await openAt()
    const garden = fake.projects.find((p) => p.title === 'Garden')!
    fake.fail('GET', new RegExp(`^/projects/${garden.id}/views/\\d+/buckets$`), 500)
    pull(card())
    await readAgain()
    await user.click(button('File'))
    expect(button('Beds')).toBeInTheDocument()
  })

  test('if only the pencil notes can’t be read, the back says so', async () => {
    const user = await openAt()
    await user.click(button('Turn'))
    await screen.findByText('under the desk')
    fake.fail('GET', /\/comments$/, 'network')
    pull(card())
    expect(await screen.findByText(/pencil notes couldn’t be read/)).toBeInTheDocument()
  })

  test('another cabinet can be opened only once it is over', async () => {
    const user = await openAt()
    fake.delay('GET', /^\/projects$/)
    pull(card())
    await user.click(button('Cabinets and log out'))
    expect(button('Garden')).toBeDisabled()
    fake.release()
    await waitFor(() => expect(button('Garden')).toBeEnabled())
    expect(card()).toHaveTextContent(CABLES)
  })

  test('a card gone to while it is being read stays on view', async () => {
    const user = await openAt(OIL)
    fake.delay('GET', /^\/projects$/)
    pull(card())
    await user.click(button('Next card'))
    fake.release()
    await readAgain()
    expect(card()).toHaveTextContent(CABLES)
  })
})

describe('a pull does nothing', () => {
  test('while something is in the typewriter, a sheet is open or a change is being saved', async () => {
    const user = await openAt()
    const before = readings()
    await user.click(button('File'))
    pull(screen.getByRole('dialog'))
    await user.click(button('Retype card'))
    pull(await screen.findByText(/^Retyping card/))
    await user.click(button('Cancel'))
    fake.delay('PATCH', /^\/tasks\/\d+$/)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'High')
    pull(card())
    expect(readings()).toBe(before)
    fake.release()
    await screen.findByText('Priority set to High.')
    expect(fake.task(CABLES).priority).toBe(3)
  })

  test.each([['in Safari', onPhone], ['on its side', onItsSide]])('%s', async (_, turn) => {
    if (turn === onPhone) resetMedia()
    turn()
    await openAt()
    const before = readings()
    pull(card())
    expect(screen.queryByText('Reading the drawers…')).not.toBeInTheDocument()
    expect(readings()).toBe(before)
  })
})
