import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn as logInAsAda } from './test/logIn'
import { onItsSide, onPhone, resetMedia } from './test/media'

const card = () => screen.getByRole('article')
const drawers = () => within(screen.getByRole('navigation', { name: 'Drawers' }))
const sheet = () => within(screen.getByRole('dialog'))
const button = (name: string) => screen.getByRole('button', { name })

/** The app on a phone, with the Open drawer pulled out at card #1. */
async function openCatalogue() {
  render(<App withdrawalCabinet={async () => fake.projects.find((p) => p.title === 'Dropped')!.id} />)
  const user = await logInAsAda()
  await screen.findByRole('heading', { level: 1 })
  return user
}

beforeEach(() => {
  onPhone()
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      {
        title: 'Open',
        tasks: [
          {
            title: 'Oil the cutting boards.',
            description: '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Sand them first</p></div></li></ul>',
          },
          {
            title: 'Sort the old cables.',
            comments: [{ comment: '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Mini-USB</p></div></li></ul>', created: '2026-05-01T12:00:00Z' }],
          },
          { title: 'Repot the monstera.', comments: Array.from({ length: 10 }, (_, i) => ({ comment: `<p>pencil note ${i + 1}</p>`, created: `2026-05-${10 + i}T12:00:00Z` })) },
        ],
      },
      { title: 'Doing', tasks: [] },
    ],
  })
  fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: [] }] })
})

describe('the bottom bar', () => {
  test('has ‹, Turn over, File… and ›, and no File this card panel', async () => {
    const user = await openCatalogue()

    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    await user.click(button('Next card'))
    expect(card()).toHaveAccessibleName('Card #2')
    await user.click(button('Previous card'))
    expect(card()).toHaveAccessibleName('Card #1')
    await user.click(button('Turn over'))
    expect(card()).toHaveAccessibleName('Card #1, back')
    expect(button('File…')).toBeEnabled()
  })

  test('on a desk there is no File… button', async () => {
    fake.clearProjects()
    fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle.'] }] })
    resetMedia()
    await openCatalogue()

    expect(screen.queryByRole('button', { name: 'File…' })).not.toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'File this card' })).toBeInTheDocument()
  })
})

describe('the File sheet', () => {
  test('File… opens it with the filing actions, and Close, Escape or a tap beside it puts it away', async () => {
    const user = await openCatalogue()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(button('File…'))
    expect(screen.getByRole('dialog', { name: 'File card #1' })).toBeInTheDocument()
    expect(sheet().getAllByRole('button').map((b) => b.textContent)).toEqual(['Open · here', 'Doing', 'Withdraw to “Dropped”', 'Retype card', 'Type a new card', 'Close'])

    await user.click(sheet().getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(button('File…'))
    // What a browser sends to a modal dialog on Escape.
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(button('File…'))
    await user.click(sheet().getByRole('heading'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // A tap on the shade around a modal dialog lands on the dialog itself.
    await user.click(screen.getByRole('dialog'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('refiling from it files the card, puts the sheet away and brings the next card forward', async () => {
    const user = await openCatalogue()

    await user.click(button('File…'))
    await user.click(sheet().getByRole('button', { name: 'Doing' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByText('Refiled to Doing.')).toBeInTheDocument()
    expect(fake.task('Oil the cutting boards.').bucket_id).toBe(fake.buckets.find((b) => b.title === 'Doing')!.id)
    expect(card()).toHaveAccessibleName('Card #2')
  })

  test('withdrawing from it withdraws the card', async () => {
    const user = await openCatalogue()

    await user.click(button('File…'))
    await user.click(sheet().getByRole('button', { name: 'Withdraw to “Dropped”' }))

    expect(await screen.findByText('Withdrawn to Dropped.')).toBeInTheDocument()
    expect(fake.task('Oil the cutting boards.').project_id).toBe(fake.projects.find((p) => p.title === 'Dropped')!.id)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('Retype card puts the card in the typewriter; the bottom bar waits until it is out again', async () => {
    const user = await openCatalogue()

    await user.click(button('File…'))
    await user.click(sheet().getByRole('button', { name: 'Retype card' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(card()).toHaveAccessibleName('Retyping card #1')
    expect(screen.queryByRole('button', { name: 'File…' })).not.toBeInTheDocument()

    await user.click(button('Cancel'))
    expect(button('File…')).toBeEnabled()
  })

  test('turning the phone on its side puts it away for good', async () => {
    const user = await openCatalogue()
    await user.click(button('File…'))

    act(onItsSide)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    act(onPhone)
    expect(button('File…')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('in an empty drawer it offers only to type a new card', async () => {
    const user = await openCatalogue()
    await user.click(drawers().getByRole('button', { name: /^Doing/ }))

    expect(button('Previous card')).toBeDisabled()
    expect(button('Turn over')).toBeDisabled()
    expect(button('Next card')).toBeDisabled()
    await user.click(button('File…'))
    expect(screen.getByRole('dialog', { name: 'File a card' })).toBeInTheDocument()
    expect(sheet().getAllByRole('button').map((b) => b.textContent)).toEqual(['Type a new card', 'Close'])

    await user.click(sheet().getByRole('button', { name: 'Type a new card' }))
    expect(card()).toHaveAccessibleName('Typing a new card')
  })
})

type User = Awaited<ReturnType<typeof openCatalogue>>

/** Selects the whole text of something, as a long press and its handles do. */
const select = (element: Element) => window.getSelection()!.selectAllChildren(element)

/** Puts a finger down on something and drags it, without lifting it yet. */
async function drag(user: User, target: Element, dx: number, dy = 0) {
  await user.pointer([
    { keys: '[TouchA>]', target, coords: { clientX: 200, clientY: 300 } },
    { pointerName: 'TouchA', target, coords: { clientX: 200 + dx / 2, clientY: 300 + dy / 2 } },
    { pointerName: 'TouchA', target, coords: { clientX: 200 + dx, clientY: 300 + dy } },
  ])
}
async function swipe(user: User, target: Element, dx: number, dy = 0) {
  await drag(user, target, dx, dy)
  await user.pointer({ keys: '[/TouchA]', target, coords: { clientX: 200 + dx, clientY: 300 + dy } })
}

describe('swiping', () => {
  test('the card follows the finger and tilts', async () => {
    const user = await openCatalogue()

    await drag(user, card(), -50)
    expect(card().style.transform).toBe('translateX(-50px) rotate(-2deg)')
  })

  test('a drag over 70 pt switches cards: to the left the next one, to the right the previous one', async () => {
    const user = await openCatalogue()

    await swipe(user, card(), -71)
    expect(card()).toHaveAccessibleName('Card #2')
    expect(card().style.transform).toBe('')
    await swipe(user, card(), 71)
    expect(card()).toHaveAccessibleName('Card #1')
    await swipe(user, card(), 71)
    expect(card()).toHaveAccessibleName('Card #3')
  })

  test('a shorter drag springs back', async () => {
    const user = await openCatalogue()

    await swipe(user, card(), -70)
    expect(card()).toHaveAccessibleName('Card #1')
    expect(card().style.transform).toBe('')
  })

  test('scrolling up or down doesn’t move the card, however far it strays sideways', async () => {
    const user = await openCatalogue()

    await drag(user, card(), -90, 200)
    expect(card().style.transform).toBe('')
    await user.pointer({ keys: '[/TouchA]', target: card(), coords: { clientX: 110, clientY: 500 } })
    expect(card()).toHaveAccessibleName('Card #1')
  })

  test('a drag the browser takes over springs back', async () => {
    const user = await openCatalogue()

    await drag(user, card(), -90)
    fireEvent.pointerCancel(card())
    expect(card()).toHaveAccessibleName('Card #1')
    expect(card().style.transform).toBe('')
  })

  test('a second finger ends the swipe', async () => {
    const user = await openCatalogue()

    await drag(user, card(), -90)
    await user.pointer({ keys: '[TouchB>]', target: card() })
    expect(card().style.transform).toBe('')
    await user.pointer([{ keys: '[/TouchA]', target: card(), coords: { clientX: 110, clientY: 300 } }, { keys: '[/TouchB]', target: card() }])
    expect(card()).toHaveAccessibleName('Card #1')
  })

  test('from the dropdown, a checkbox or a field it never moves the card', async () => {
    const user = await openCatalogue()

    await swipe(user, within(card()).getByRole('combobox', { name: 'Priority' }), -90)
    await swipe(user, within(card()).getByRole('checkbox'), -90)
    expect(card()).toHaveAccessibleName('Card #1')

    await user.click(button('Turn over'))
    await swipe(user, within(card()).getByLabelText('Add a pencil note'), -90)
    await swipe(user, within(card()).getByRole('button', { name: 'Add' }), -90)
    expect(card()).toHaveAccessibleName('Card #1, back')
  })

  test('a tap on a checklist item’s text ticks it', async () => {
    const user = await openCatalogue()

    await user.pointer({ keys: '[TouchA]', target: within(card()).getByText('Sand them first') })

    expect(await screen.findByRole('checkbox', { checked: true })).toBeInTheDocument()
    expect(fake.task('Oil the cutting boards.').description).toContain('data-checked="true"')
    expect(card()).toHaveAccessibleName('Card #1')
  })

  test('selecting a checklist item’s text doesn’t tick it; its box still does', async () => {
    await openCatalogue()
    const text = within(card()).getByText('Sand them first')

    select(text)
    fireEvent.click(text)
    expect(fake.task('Oil the cutting boards.').description).toContain('data-checked="false"')
    expect(within(card()).getByRole('checkbox')).toBeEnabled()

    fireEvent.click(within(card()).getByRole('checkbox'))
    expect(await screen.findByRole('checkbox', { checked: true })).toBeInTheDocument()
    expect(fake.task('Oil the cutting boards.').description).toContain('data-checked="true"')
  })

  test('a long press on a checklist item’s text doesn’t tick it, even if it selects nothing', async () => {
    const user = await openCatalogue()
    const text = within(card()).getByText('Sand them first')

    await user.pointer({ keys: '[TouchA>]', target: text })
    await new Promise((resolve) => setTimeout(resolve, 600))
    await user.pointer({ keys: '[/TouchA]', target: text })
    expect(within(card()).getByRole('checkbox')).toBeEnabled()
    expect(fake.task('Oil the cutting boards.').description).toContain('data-checked="false"')

    await user.pointer({ keys: '[TouchA]', target: text })
    expect(await screen.findByRole('checkbox', { checked: true })).toBeInTheDocument()
  })

  test('while text on the card is selected, a drag doesn’t move the card', async () => {
    await openCatalogue()
    const title = within(card()).getByText('Oil the cutting boards.')
    const finger = { pointerId: 7, pointerType: 'touch', isPrimary: true, clientY: 300 }
    const dragLeft = (transform: string) => {
      fireEvent.pointerDown(title, { ...finger, clientX: 200 })
      fireEvent.pointerMove(title, { ...finger, clientX: 100 })
      expect(card().style.transform).toBe(transform)
      fireEvent.pointerUp(title, { ...finger, clientX: 100 })
    }

    select(title)
    dragLeft('')
    expect(card()).toHaveAccessibleName('Card #1')

    window.getSelection()!.removeAllRanges()
    dragLeft('translateX(-100px) rotate(-4deg)')
    expect(card()).toHaveAccessibleName('Card #2')
  })

  test('does nothing while the card is in the typewriter', async () => {
    const user = await openCatalogue()
    await user.click(button('File…'))
    await user.click(sheet().getByRole('button', { name: 'Retype card' }))

    await swipe(user, card(), -90)
    expect(card()).toHaveAccessibleName('Retyping card #1')
  })
})

describe('swiping on the back', () => {
  test('turns the continuation cards, and past the last or first one goes to the next or previous card', async () => {
    const user = await openCatalogue()
    await user.click(button('Previous card'))
    await user.click(button('Turn over'))
    expect(await screen.findByText('Card 1 of 2')).toBeInTheDocument()

    await swipe(user, card(), -40)
    expect(screen.getByText('Card 1 of 2')).toBeInTheDocument()
    await swipe(user, card(), -90)
    expect(screen.getByText('Card 2 of 2')).toBeInTheDocument()
    expect(card()).toHaveAccessibleName('Card #3, back')
    expect(card().style.transform).toBe('')
    await swipe(user, card(), 90)
    expect(screen.getByText('Card 1 of 2')).toBeInTheDocument()

    await swipe(user, card(), 90)
    expect(card()).toHaveAccessibleName('Card #2')
    await user.click(button('Next card'))
    await user.click(button('Turn over'))
    await screen.findByText('Card 1 of 2')
    await swipe(user, card(), -90)
    await swipe(user, card(), -90)
    expect(card()).toHaveAccessibleName('Card #1')
  })

  test('a continuation card opens at its top, however far the one before was scrolled', async () => {
    const user = await openCatalogue()
    await user.click(button('Previous card'))
    await user.click(button('Turn over'))
    await screen.findByText('Card 1 of 2')
    card().scrollTop = 120

    await swipe(user, card(), -90)
    expect(screen.getByText('Card 2 of 2')).toBeInTheDocument()
    expect(card().scrollTop).toBe(0)
  })

  test('a tap on a checklist in a pencil note does nothing: there it can’t be ticked', async () => {
    const user = await openCatalogue()
    await user.click(button('Next card'))
    await user.click(button('Turn over'))

    await user.pointer({ keys: '[TouchA]', target: await screen.findByText('Mini-USB') })
    expect(card()).toHaveAccessibleName('Card #2, back')
    expect(fake.task('Sort the old cables.').comments[0].comment).toContain('data-checked="false"')
  })

  test('a back without continuation cards goes to the next card', async () => {
    const user = await openCatalogue()
    await user.click(button('Turn over'))

    await swipe(user, card(), -90)
    expect(card()).toHaveAccessibleName('Card #2')
  })
})
