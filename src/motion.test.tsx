import { readFileSync } from 'node:fs'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'
import { allowMotion, onPhone, reduceMotion } from './test/media'

const card = () => screen.getByRole('article')
const button = (name: string) => screen.getByRole('button', { name })
const drawer = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Drawers' })).getByRole('button', { name })
const tab = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Cards in this drawer' })).getByRole('button', { name })
/** Cards that only lie in the pile for the eye, such as one that is leaving or the one behind: out of reach, and not read out. */
const cardsNotOnView = () => screen.queryAllByRole('article', { hidden: true }).filter((c) => c !== card())
/** The card that left last; fails if none is leaving. */
function leaving() {
  const card = cardsNotOnView().find((c) => c.closest('.leaving'))
  if (!card) throw new Error('No card is leaving.')
  return card
}
/** What the stylesheet makes an element do, e.g. "leaveLeft 0.34s …"; "none" if it stands still. */
const animation = (element: Element) => getComputedStyle(element).animation || 'none'

/** What slides up: the paper of the open sheet, not the shade around it. */
const sheetPaper = () => button('Close').parentElement!

const COMES_FORWARD = /comeForward (0)?\.34s/
const LEAVES_LEFT = /leaveLeft (0)?\.34s/
const LEAVES_RIGHT = /leaveRight (0)?\.34s/
const FLIP = /turnOver (0)?\.28s/

/** The animation the card is playing is over, by the names React listens for: jsdom has no AnimationEvent, so it takes the prefixed one. */
function animationEnds(of = card()) {
  const animationName = animation(of).split(' ')[0]
  for (const name of ['animationend', 'webkitAnimationEnd']) fireEvent(of, Object.assign(new Event(name, { bubbles: true }), { animationName }))
}

/** More than fit on one back. */
const manyNotes = Array.from({ length: 5 }, (_, i) => ({ comment: `<p>${`day ${i + 1}: turned towards the window. `.repeat(3)}</p>`, created: `2026-05-${10 + i}T12:00:00Z` }))

let styles: HTMLStyleElement
beforeEach(() => {
  allowMotion()
  // The real stylesheet, so that these tests see the animations a browser would play.
  styles = document.createElement('style')
  styles.textContent = readFileSync('src/styles.css', 'utf8')
  document.head.append(styles)
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Open', tasks: [{ title: 'Oil the cutting boards.', comments: [{ comment: '<p>use walnut oil</p>', created: '2026-05-10T12:00:00Z' }] }, 'Sort the old cables.', { title: 'Repot the monstera.', comments: manyNotes }] },
      { title: 'Doing', tasks: ['Bake rye crackers.'] },
      { title: 'Done', tasks: [] },
    ],
  })
  fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle.'] }] })
})
afterEach(() => styles.remove())

async function openCatalogue() {
  render(<App withdrawalCabinet={async () => fake.projects.find((p) => p.title === 'Dropped')!.id} />)
  const user = await logIn()
  await screen.findByRole('heading', { level: 1 })
  return user
}

const finger = { pointerId: 1, pointerType: 'touch', isPrimary: true, clientY: 300 }
const putFingerDown = () => fireEvent.pointerDown(card(), { ...finger, clientX: 200 })
const dragTo = (dx: number) => fireEvent.pointerMove(card(), { ...finger, clientX: 200 + dx })
const letGo = (dx: number) => fireEvent.pointerUp(card(), { ...finger, clientX: 200 + dx })
function swipe(dx: number) {
  putFingerDown()
  dragTo(dx)
  letGo(dx)
}
/** The card on view has sprung back; jsdom has no TransitionEvent either. */
function springsBack() {
  for (const name of ['transitionend', 'webkitTransitionEnd']) fireEvent(card(), Object.assign(new Event(name, { bubbles: true }), { propertyName: 'transform' }))
}

/** The card on view came forward, and the one named left to that side. */
function expectUncovered(left: string, side: RegExp) {
  expect(animation(card())).toMatch(COMES_FORWARD)
  expect(leaving()).toHaveAttribute('aria-label', left)
  expect(animation(leaving())).toMatch(side)
  expect(leaving().closest('[inert]')).toHaveAttribute('aria-hidden', 'true')
}

describe('a card moves out of the way of another', () => {
  test('the first card on view is simply there', async () => {
    await openCatalogue()
    expect(animation(card())).toBe('none')
    expect(cardsNotOnView()).toEqual([])
  })

  test('to the left for the next card, to the right for the previous one, also around the ends of the drawer', async () => {
    const user = await openCatalogue()
    await user.click(button('Previous card'))
    expect(card()).toHaveAccessibleName('Card #3')
    expectUncovered('Card #1', LEAVES_RIGHT)
    await user.click(button('Next card'))
    expect(card()).toHaveAccessibleName('Card #1')
    expectUncovered('Card #3', LEAVES_LEFT)
  })

  test('and is gone once it is out of the way', async () => {
    const user = await openCatalogue()
    await user.click(button('Next card'))
    expectUncovered('Card #1', LEAVES_LEFT)
    animationEnds(leaving())
    expect(cardsNotOnView()).toEqual([])
    animationEnds()
    expect(animation(card())).toBe('none')
  })

  test('with its back up if it was turned over', async () => {
    const user = await openCatalogue()
    await user.click(button('Turn'))
    await screen.findByText('use walnut oil')
    await user.click(button('Next card'))
    expectUncovered('Card #1, back', LEAVES_LEFT)
    expect(leaving()).toHaveTextContent('use walnut oil')
  })

  test('to the right for a related card further left in the drawer, to the left for any other', async () => {
    fake.relate('Repot the monstera.', 'related', 'Sort the old cables.')
    fake.relate('Sort the old cables.', 'related', 'Bake rye crackers.')
    const user = await openCatalogue()
    await user.click(tab(/Repot/))
    await user.click(button('#2: Sort the old cables.'))
    expectUncovered('Card #3', LEAVES_RIGHT)
    expect(card()).toHaveFocus()
    await user.click(button('#4: Bake rye crackers.'))
    expectUncovered('Card #2', LEAVES_LEFT)
  })

  test('to the side the finger went', async () => {
    onPhone()
    await openCatalogue()
    swipe(-100)
    expect(card()).toHaveAccessibleName('Card #2')
    expectUncovered('Card #1', LEAVES_LEFT)
    swipe(100)
    expect(card()).toHaveAccessibleName('Card #1')
    expectUncovered('Card #2', LEAVES_RIGHT)
  })

  test('to the side away from the tab that was picked', async () => {
    const user = await openCatalogue()
    await user.click(tab(/monstera/))
    expectUncovered('Card #1', LEAVES_LEFT)
    await user.click(tab(/cables/))
    expectUncovered('Card #3', LEAVES_RIGHT)
  })

  test('to the left for another drawer’s card, even to and from an empty drawer’s', async () => {
    const user = await openCatalogue()
    await user.click(button('Previous card'))
    await user.click(drawer(/^Doing/))
    expectUncovered('Card #3', LEAVES_LEFT)
    await user.click(drawer(/^Done/))
    const empty = () => screen.getByText('This drawer is empty.').closest('.card-face')!
    expect(animation(empty())).toMatch(COMES_FORWARD)
    await user.click(drawer(/^Open/))
    expect(animation(card())).toMatch(COMES_FORWARD)
    expect(animation(empty())).toMatch(LEAVES_LEFT)
  })

  test('to the left after filing it, whichever way the user browsed before', async () => {
    const user = await openCatalogue()
    await user.click(button('Previous card'))
    await user.click(button('Doing'))
    await screen.findByText('Refiled to Doing.')
    expectUncovered('Card #3', LEAVES_LEFT)
  })

  test('but not in a drawer with one card, then or later', async () => {
    const user = await openCatalogue()
    await user.click(drawer(/^Doing/))
    animationEnds(leaving())
    animationEnds()
    await user.click(button('Previous card'))
    expect(animation(card())).toBe('none')
    expect(cardsNotOnView()).toEqual([])
    await user.click(drawer(/^Open/))
    expectUncovered('Card #4', LEAVES_LEFT)
  })

  test('another cabinet’s first card is simply there, also when it was looked up', async () => {
    fake.relate('Learn to juggle.', 'related', 'Sort the old cables.')
    const user = await openCatalogue()
    await user.click(button('Previous card'))
    await user.click(button('Dropped'))
    expect(await screen.findByText('Learn to juggle.')).toBeInTheDocument()
    expect(animation(card())).toBe('none')
    expect(cardsNotOnView()).toEqual([])
    await user.click(button('Board #2: Sort the old cables.'))
    expect(await screen.findByRole('article', { name: 'Card #2' })).toHaveFocus()
    expect(animation(card())).toBe('none')
    expect(cardsNotOnView()).toEqual([])
  })

  test('a related card that left the drawer for another cabinet is simply there, though its old copy is further left', async () => {
    fake.relate('Repot the monstera.', 'related', 'Sort the old cables.')
    const user = await openCatalogue()
    await user.click(tab(/Repot/))
    const dropped = fake.projects.find((p) => p.title === 'Dropped')!.id
    Object.assign(fake.task('Sort the old cables.'), { project_id: dropped, bucket_id: fake.task('Learn to juggle.').bucket_id, index: 9 })
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'High')
    await screen.findByText('Priority set to High.')
    await user.click(button('Dropped #9: Sort the old cables.'))
    expect(await screen.findByRole('article')).toHaveAccessibleName('Card #9')
    expect(animation(card())).toBe('none')
  })

  test('a new card just typed is simply there', async () => {
    const user = await openCatalogue()
    await user.click(button('Type a new card'))
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Wax the drawer runners.')
    await user.click(button('Save card'))
    expect(await screen.findByRole('article', { name: 'Card #5' })).toBeInTheDocument()
    expect(animation(card())).toBe('none')
    expect(cardsNotOnView()).toEqual([])
  })
})

describe('during a swipe', () => {
  /** The one card behind the card on view. */
  const behind = () => {
    expect(cardsNotOnView()).toHaveLength(1)
    return cardsNotOnView()[0]
  }

  test('the next or previous card lies behind with its whole front, whichever way the finger goes', async () => {
    await openCatalogue()
    putFingerDown()
    expect(cardsNotOnView()).toEqual([])
    dragTo(-20)
    expect(behind()).toHaveTextContent('Sort the old cables.')
    expect(behind()).toHaveTextContent('Open')
    expect(behind().closest('[inert]')).toHaveAttribute('aria-hidden', 'true')
    dragTo(20)
    expect(behind()).toHaveTextContent('Repot the monstera.')
  })

  test('the card behind is the very one that comes on view', async () => {
    await openCatalogue()
    putFingerDown()
    dragTo(-100)
    const next = behind()
    letGo(-100)
    expect(card()).toBe(next)
    expectUncovered('Card #1', LEAVES_LEFT)
  })

  test('a card let go too early springs back over the one behind, which is there until then', async () => {
    await openCatalogue()
    putFingerDown()
    dragTo(-60)
    letGo(-60)
    expect(card()).toHaveAccessibleName('Card #1')
    expect(getComputedStyle(card()).transition).toContain('transform')
    expect(behind()).toHaveAttribute('aria-label', 'Card #2')
    springsBack()
    expect(cardsNotOnView()).toEqual([])
  })

  test('the next swipe doesn’t wait for the last card to be gone', async () => {
    await openCatalogue()
    swipe(-100)
    swipe(-100)
    expect(card()).toHaveAccessibleName('Card #3')
    expect(cardsNotOnView().map((c) => c.getAttribute('aria-label'))).toEqual(['Card #2', 'Card #1'])
  })

  test('a drawer’s only card has none behind it and stays', async () => {
    const user = await openCatalogue()
    await user.click(drawer(/^Doing/))
    animationEnds(leaving())
    putFingerDown()
    dragTo(-100)
    expect(cardsNotOnView()).toEqual([])
    letGo(-100)
    expect(card()).toHaveAccessibleName('Card #4')
    expect(cardsNotOnView()).toEqual([])
  })

  test('on the back the next continuation card lies behind, and past either end the front of another card', async () => {
    const user = await openCatalogue()
    await user.click(tab(/monstera/))
    animationEnds(leaving())
    await user.click(button('Turn'))
    await screen.findByText('Card 1 of 2')
    putFingerDown()
    dragTo(20)
    expect(behind()).toHaveAttribute('aria-label', 'Card #2')
    dragTo(-100)
    expect(behind()).toHaveTextContent('Card 2 of 2')
    letGo(-100)
    expect(card()).toHaveTextContent('Card 2 of 2')
    expect(card()).toHaveAccessibleName('Card #3, back')
    expect(leaving()).toHaveTextContent('Card 1 of 2')
    expectUncovered('Card #3, back', LEAVES_LEFT)
    animationEnds(leaving())
    putFingerDown()
    dragTo(-100)
    expect(behind()).toHaveAttribute('aria-label', 'Card #1')
    letGo(-100)
    expect(card()).toHaveAccessibleName('Card #1')
  })

  test('a card still coming forward follows the next finger, and springs back over the one behind it', async () => {
    await openCatalogue()
    swipe(-100)
    putFingerDown()
    dragTo(-60)
    expect(animation(card())).toBe('none')
    letGo(-60)
    expect(getComputedStyle(card()).transition).toContain('transform')
    springsBack()
    animationEnds(leaving())
    expect(cardsNotOnView()).toEqual([])
  })

  test('a card turned over while it springs back has no card left behind it', async () => {
    const user = await openCatalogue()
    putFingerDown()
    dragTo(-60)
    letGo(-60)
    await user.click(button('Turn'))
    expect(cardsNotOnView()).toEqual([])
    expect(animation(card())).toMatch(FLIP)
  })

  test('the card behind shows what was saved meanwhile, and is gone once it is filed elsewhere', async () => {
    const user = await openCatalogue()
    fake.delay('PATCH', /^\/tasks\//)
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'High')
    await user.click(button('Next card'))
    animationEnds(leaving())
    putFingerDown()
    dragTo(60)
    fake.release()
    await screen.findByText('Priority set to High.')
    expect(within(behind()).getByRole('combobox', { hidden: true })).toHaveDisplayValue('High')
    letGo(60)
    springsBack()

    await user.click(button('Previous card'))
    animationEnds(leaving())
    fake.delay('PUT', /\/buckets\/\d+\/tasks$/)
    await user.click(button('Doing'))
    await user.click(button('Next card'))
    animationEnds(leaving())
    putFingerDown()
    dragTo(60)
    fake.release()
    await screen.findByText('Refiled to Doing.')
    expect(behind()).toHaveAttribute('aria-label', 'Card #3')
    letGo(100)
    expect(card()).toHaveAccessibleName('Card #3')
  })

  test('a back that leaves while its continuation card is still coming forward is gone afterwards', async () => {
    const user = await openCatalogue()
    await user.click(tab(/monstera/))
    animationEnds(leaving())
    await user.click(button('Turn'))
    await screen.findByText('Card 1 of 2')
    swipe(-100)
    animationEnds(leaving())
    swipe(-100)
    expectUncovered('Card #3, back', LEAVES_LEFT)
    animationEnds(leaving())
    expect(cardsNotOnView()).toEqual([])
  })

  test('a continuation card swiped to during the flip doesn’t flip', async () => {
    const user = await openCatalogue()
    await user.click(tab(/monstera/))
    await user.click(button('Turn'))
    await screen.findByText('Card 1 of 2')
    swipe(-100)
    animationEnds()
    expect(animation(card())).toBe('none')
  })

  test('the card on view gets the focus when the control that had it left with its card during a save', async () => {
    const user = await openCatalogue()
    await user.click(tab(/monstera/))
    fake.delay('PATCH', /^\/tasks\//)
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'High')
    swipe(100)
    fake.release()
    await screen.findByText('Priority set to High.')
    expectUncovered('Card #3', LEAVES_RIGHT)
    await waitFor(() => expect(card()).toHaveFocus())
  })

  test('the focus stays on the back when a continuation card that had it moves away', async () => {
    const user = await openCatalogue()
    await user.click(tab(/monstera/))
    await user.click(button('Turn'))
    await screen.findByText('Card 1 of 2')
    act(() => button('Next continuation card').focus())
    swipe(-100)
    expect(card()).toHaveTextContent('Card 2 of 2')
    expect(card()).toHaveFocus()
  })
})

describe('the other motion', () => {
  test('a card flips when it is turned over, and only then', async () => {
    const user = await openCatalogue()
    await user.click(button('Next card'))
    await user.click(button('Turn'))
    expect(animation(card())).toMatch(FLIP)
    await user.click(button('Front'))
    expect(animation(card())).toMatch(FLIP)
    animationEnds()
    expect(animation(card())).toBe('none')
  })

  test('the File sheet slides up', async () => {
    onPhone()
    const user = await openCatalogue()
    await user.click(button('File'))
    expect(animation(sheetPaper())).toMatch(/sheetIn (0)?\.28s/)
  })

  test('a slip slides in from below on the desktop', async () => {
    const user = await openCatalogue()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'High')
    expect(animation(await screen.findByText('Priority set to High.'))).toMatch(/slipIn (0)?\.25s/)
  })

  test('two slips at once each slide in once', async () => {
    fake.fail('PATCH', /^\/tasks\/\d+$/, 'network')
    const user = await openCatalogue()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'High')
    const first = await screen.findByText(/^Priority not changed: /)
    animationEnds(first)
    fake.fail('POST', /^\/logout$/, 'network')
    await user.click(button('Log out'))
    const second = await screen.findByText(/^Not logged out: /)
    expect(animation(second)).toMatch(/slipIn (0)?\.25s/)
    animationEnds(second)

    expect(animation(first)).toBe('none')
    expect(animation(second)).toBe('none')
  })

  test('on the iPhone it slides in from above, once: not again when a sheet opens under it or is put away', async () => {
    onPhone()
    const user = await openCatalogue()
    const slip = () => screen.getByText('Priority set to High.')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'High')
    await screen.findByText('Priority set to High.')
    expect(animation(slip())).toMatch(/slipInFromAbove (0)?\.25s/)
    animationEnds(slip())

    await user.click(button('File'))
    expect(screen.getByRole('dialog')).toContainElement(slip())
    expect(animation(slip())).toBe('none')
    await user.click(button('Close'))
    expect(animation(slip())).toBe('none')
  })
})

describe('with Reduce Motion on', () => {
  test('nothing moves away, flips or springs back', async () => {
    onPhone()
    reduceMotion()
    const user = await openCatalogue()

    await user.click(button('Next card'))
    expect(card()).toHaveAccessibleName('Card #2')
    expect(cardsNotOnView()).toEqual([])
    expect(animation(card())).toBe('none')
    expect(getComputedStyle(card()).transition || 'none').toBe('none')
    await user.click(button('Turn'))
    expect(card()).toHaveAccessibleName('Card #2, back')
    expect(animation(card())).toBe('none')

    await user.click(button('File'))
    expect(animation(sheetPaper())).toBe('none')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Doing' }))
    expect(animation(await screen.findByText('Refiled to Doing.'))).toBe('none')
  })

  test('the card still follows the finger and uncovers the one behind; let go, it is back or gone at once', async () => {
    reduceMotion()
    await openCatalogue()
    putFingerDown()
    dragTo(-60)
    expect(card().style.transform).toBe('translateX(-60px) rotate(-2.4deg)')
    expect(cardsNotOnView()).toHaveLength(1)
    letGo(-60)
    expect(cardsNotOnView()).toEqual([])
    swipe(-100)
    expect(card()).toHaveAccessibleName('Card #2')
    expect(cardsNotOnView()).toEqual([])
  })

  test('turning it on while the catalogue is open works at once', async () => {
    const user = await openCatalogue()
    await user.click(button('Next card'))
    expectUncovered('Card #1', LEAVES_LEFT)
    act(reduceMotion)
    expect(cardsNotOnView()).toEqual([])
    expect(animation(card())).toBe('none')
  })
})
