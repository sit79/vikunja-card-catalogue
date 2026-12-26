import { readFileSync } from 'node:fs'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'
import { onPhone, reduceMotion } from './test/media'

const card = () => screen.getByRole('article')
const button = (name: string) => screen.getByRole('button', { name })
const drawer = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Drawers' })).getByRole('button', { name })
const tab = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Cards in this drawer' })).getByRole('button', { name })
/** What the stylesheet makes an element do, e.g. "slideFromRight 0.34s …"; "none" if it stands still. */
const animation = (element: Element) => getComputedStyle(element).animation || 'none'

const FROM_RIGHT = /slideFromRight (0)?\.34s/
const FROM_LEFT = /slideFromLeft (0)?\.34s/
const FLIP = /turnOver (0)?\.28s/

/** The card's animation is over, by the name React listens for: jsdom has no AnimationEvent, so it takes the prefixed one. */
function animationEnds() {
  fireEvent(card(), new Event('animationend', { bubbles: true }))
  fireEvent(card(), new Event('webkitAnimationEnd', { bubbles: true }))
}

let styles: HTMLStyleElement
beforeEach(() => {
  // The real stylesheet, so that these tests see the animations a browser would play.
  styles = document.createElement('style')
  styles.textContent = readFileSync('src/styles.css', 'utf8')
  document.head.append(styles)
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Open', tasks: ['Oil the cutting boards.', 'Sort the old cables.', 'Repot the monstera.'] },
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

function swipe(dx: number) {
  const finger = { pointerId: 1, pointerType: 'touch', isPrimary: true, clientY: 300 }
  fireEvent.pointerDown(card(), { ...finger, clientX: 200 })
  fireEvent.pointerMove(card(), { ...finger, clientX: 200 + dx })
  fireEvent.pointerUp(card(), { ...finger, clientX: 200 + dx })
}

describe('cards slide in from the matching side', () => {
  test('the first card on view is simply there', async () => {
    await openCatalogue()
    expect(animation(card())).toBe('none')
  })

  test('a related card further left in the drawer from the left, any other from the right', async () => {
    fake.relate('Repot the monstera.', 'related', 'Sort the old cables.')
    fake.relate('Sort the old cables.', 'related', 'Bake rye crackers.')
    const user = await openCatalogue()
    await user.click(tab(/Repot/))
    await user.click(button('#2: Sort the old cables.'))
    expect(animation(card())).toMatch(FROM_LEFT)
    await user.click(button('#4: Bake rye crackers.'))
    expect(animation(card())).toMatch(FROM_RIGHT)
  })

  test('a related card that left the drawer for another cabinet from the right, though its old copy is further left', async () => {
    fake.relate('Repot the monstera.', 'related', 'Sort the old cables.')
    const user = await openCatalogue()
    await user.click(tab(/Repot/))
    const dropped = fake.projects.find((p) => p.title === 'Dropped')!.id
    Object.assign(fake.task('Sort the old cables.'), { project_id: dropped, bucket_id: fake.task('Learn to juggle.').bucket_id, index: 9 })
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'High')
    await screen.findByText('Priority set to High.')
    await user.click(button('Dropped #9: Sort the old cables.'))
    expect(await screen.findByRole('article')).toHaveAccessibleName('Card #9')
    expect(animation(card())).toMatch(FROM_RIGHT)
  })

  test('the next card from the right, the previous one from the left, also around the ends of the drawer', async () => {
    const user = await openCatalogue()
    await user.click(button('Previous card'))
    expect(card()).toHaveAccessibleName('Card #3')
    expect(animation(card())).toMatch(FROM_LEFT)
    await user.click(button('Next card'))
    expect(card()).toHaveAccessibleName('Card #1')
    expect(animation(card())).toMatch(FROM_RIGHT)
  })

  test('a swiped card comes from the side the finger came from', async () => {
    onPhone()
    await openCatalogue()
    swipe(-100)
    expect(card()).toHaveAccessibleName('Card #2')
    expect(animation(card())).toMatch(FROM_RIGHT)
    swipe(100)
    expect(card()).toHaveAccessibleName('Card #1')
    expect(animation(card())).toMatch(FROM_LEFT)
  })

  test('a card picked by its tab comes from the side its tab is on', async () => {
    const user = await openCatalogue()
    await user.click(tab(/monstera/))
    expect(animation(card())).toMatch(FROM_RIGHT)
    await user.click(tab(/cables/))
    expect(animation(card())).toMatch(FROM_LEFT)
  })

  test('another drawer’s card, even an empty drawer’s, and another cabinet’s come from the right', async () => {
    const user = await openCatalogue()
    await user.click(button('Previous card'))
    await user.click(drawer(/^Doing/))
    expect(animation(card())).toMatch(FROM_RIGHT)
    await user.click(drawer(/^Done/))
    expect(animation(screen.getByText('This drawer is empty.').closest('.card-face')!)).toMatch(FROM_RIGHT)
    await user.click(button('Dropped'))
    expect(await screen.findByText('Learn to juggle.')).toBeInTheDocument()
    expect(animation(card())).toMatch(FROM_RIGHT)
  })

  test('after filing a card the one behind it comes from the right, whichever way the user browsed before', async () => {
    const user = await openCatalogue()
    await user.click(button('Previous card'))
    await user.click(button('Doing'))
    await screen.findByText('Refiled to Doing.')
    expect(animation(card())).toMatch(FROM_RIGHT)
  })

  test('in a drawer with one card, Previous and Next move nothing, then or later', async () => {
    const user = await openCatalogue()
    await user.click(drawer(/^Doing/))
    animationEnds()
    await user.click(button('Previous card'))
    expect(animation(card())).toBe('none')
    await user.click(drawer(/^Open/))
    expect(animation(card())).toMatch(FROM_RIGHT)
  })
})

describe('the other motion', () => {
  test('a card flips when it is turned over, and only then', async () => {
    const user = await openCatalogue()
    await user.click(button('Next card'))
    await user.click(button('Turn over'))
    expect(animation(card())).toMatch(FLIP)
    await user.click(button('Front'))
    expect(animation(card())).toMatch(FLIP)
    animationEnds()
    expect(animation(card())).toBe('none')
  })

  test('the File sheet slides up', async () => {
    onPhone()
    const user = await openCatalogue()
    await user.click(button('File…'))
    expect(animation(screen.getByRole('dialog'))).toMatch(/sheetIn (0)?\.28s/)
  })
})

describe('with Reduce Motion on', () => {
  test('nothing slides, flips or springs back', async () => {
    onPhone()
    reduceMotion()
    const user = await openCatalogue()

    await user.click(button('Next card'))
    expect(card()).toHaveAccessibleName('Card #2')
    expect(animation(card())).toBe('none')
    expect(getComputedStyle(card()).transition || 'none').toBe('none')
    await user.click(button('Turn over'))
    expect(card()).toHaveAccessibleName('Card #2, back')
    expect(animation(card())).toBe('none')

    await user.click(button('File…'))
    expect(animation(screen.getByRole('dialog'))).toBe('none')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Doing' }))
    expect(animation(await screen.findByText('Refiled to Doing.'))).toBe('none')
  })

  test('turning it on while the catalogue is open works at once', async () => {
    const user = await openCatalogue()
    await user.click(button('Next card'))
    expect(animation(card())).toMatch(FROM_RIGHT)
    act(reduceMotion)
    expect(animation(card())).toBe('none')
  })
})
