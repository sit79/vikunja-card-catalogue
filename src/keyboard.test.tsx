import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'

const card = () => screen.getByRole('article')
const button = (name: string) => screen.getByRole('button', { name })
const box = (name: string) => within(card()).getByRole('checkbox', { name })
const item = (text: string) => `<li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>${text}</p></div></li>`

type User = ReturnType<typeof userEvent.setup>

/** Presses Tab until this control has the focus, as someone without a mouse would. */
async function tabTo(user: User, control: () => HTMLElement) {
  for (let i = 0; i < 60; i++) {
    if (document.activeElement === control()) return
    await user.tab()
  }
  throw new Error(`Tab never reached ${control().outerHTML.slice(0, 120)}`)
}
async function press(user: User, control: () => HTMLElement, key = '{Enter}') {
  await tabTo(user, control)
  await user.keyboard(key)
}

/** Every control on the page that can be used right now. */
const controls = () =>
  [...document.querySelectorAll<HTMLElement>('button, select, input, a[href], [contenteditable="true"]')].filter((c) => !(c as HTMLButtonElement).disabled)

async function tabsThroughAll(user: User) {
  const visited = new Set<Element | null>()
  for (let i = 0; i < 60; i++) {
    await user.tab()
    visited.add(document.activeElement)
  }
  return controls().filter((c) => !visited.has(c)).map((c) => c.outerHTML)
}

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      {
        title: 'Open',
        tasks: [
          {
            title: 'Oil the cutting boards.',
            description: `<p>See <a href="https://example.com">the guide</a>.</p><ul data-type="taskList">${item('Sand them')}${item('Oil them')}</ul>`,
            comments: [{ comment: '<p>linseed oil</p>', created: '2026-05-01T12:00:00Z' }],
          },
          {
            title: 'Sort the old cables.',
            description: `<ul data-type="taskList">${item('Mini-USB')}</ul>`,
            comments: Array.from({ length: 10 }, (_, i) => ({ comment: `<p>pencil note ${i + 1}</p>`, created: `2026-05-${10 + i}T12:00:00Z` })),
          },
        ],
      },
      { title: 'Doing', tasks: [] },
    ],
  })
  fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: [] }] })
})

/** Logs in without a mouse. */
async function openCatalogue() {
  render(<App withdrawalCabinet={async () => fake.projects.find((p) => p.title === 'Dropped')!.id} />)
  const user = userEvent.setup()
  await screen.findByLabelText('Username')
  await tabTo(user, () => screen.getByLabelText('Username'))
  await user.keyboard('ada')
  await tabTo(user, () => screen.getByLabelText('Password'))
  await user.keyboard('correct horse{Enter}')
  await screen.findByRole('heading', { level: 1 })
  return user
}

describe('everything can be reached with Tab', () => {
  test('on the front, on the back and in the typewriter', async () => {
    const user = await openCatalogue()
    expect(await tabsThroughAll(user)).toEqual([])
    await press(user, () => button('Turn'))
    await screen.findByText('linseed oil')
    expect(await tabsThroughAll(user)).toEqual([])
    await press(user, () => button('Retype title & description'))
    expect(await tabsThroughAll(user)).toEqual([])
  })

  test('a long front can be scrolled: its text takes the focus', async () => {
    const user = await openCatalogue()
    await tabTo(user, () => within(card()).getByRole('group', { name: 'Card text' }))
  })
})

describe('the focus stays where the user is working', () => {
  test('on a checklist box once it is ticked, so that the next one is a Tab away', async () => {
    const user = await openCatalogue()
    await press(user, () => box('Sand them'), ' ')
    await waitFor(() => expect(box('Sand them')).toBeChecked())
    await waitFor(() => expect(box('Sand them')).toHaveFocus())
    await user.tab()
    expect(box('Oil them')).toHaveFocus()
  })

  test('but not if the user has gone on meanwhile', async () => {
    const user = await openCatalogue()
    fake.delay('PATCH', /^\/tasks\//)
    await press(user, () => box('Sand them'), ' ')
    await tabTo(user, () => button('Next card'))
    fake.release()
    await waitFor(() => expect(box('Sand them')).toBeChecked())
    expect(button('Next card')).toHaveFocus()
  })

  test('and never on another card’s box, if the card was swiped away meanwhile', async () => {
    const user = await openCatalogue()
    fake.delay('PATCH', /^\/tasks\//)
    await press(user, () => box('Sand them'), ' ')
    const finger = { pointerId: 1, pointerType: 'touch', isPrimary: true, clientY: 300 }
    fireEvent.pointerDown(card(), { ...finger, clientX: 300 })
    fireEvent.pointerMove(card(), { ...finger, clientX: 200 })
    fireEvent.pointerUp(card(), { ...finger, clientX: 200 })
    expect(card()).toHaveAccessibleName('Card #2')
    fake.release()
    expect(await screen.findByText(/^Ticked/)).toBeInTheDocument()
    expect(box('Mini-USB')).not.toHaveFocus()
  })

  test('filing a drawer’s last card: on the empty drawer’s card', async () => {
    const user = await openCatalogue()
    await press(user, () => button('Doing'))
    await screen.findByText('Refiled to Doing.')
    await waitFor(() => expect(button('Doing')).toHaveFocus())
    await user.keyboard('{Enter}')
    const empty = await screen.findByText('This drawer is empty.')
    await waitFor(() => expect(empty.parentElement).toHaveFocus())
  })

  test('at the last continuation card: on the button that turns back', async () => {
    const user = await openCatalogue()
    await press(user, () => button('Next card'))
    await press(user, () => button('Turn'))
    await screen.findByText('pencil note 10')
    await tabTo(user, () => button('Next continuation card'))
    for (let i = 0; i < 10 && !(button('Next continuation card') as HTMLButtonElement).disabled; i++) await user.keyboard('{Enter}')
    expect(button('Next continuation card')).toBeDisabled()
    expect(button('Previous continuation card')).toHaveFocus()
  })

  test.each(['Cancel', 'Save card'])('retyping ends with %s: the focus goes to the card', async (end) => {
    const user = await openCatalogue()
    await press(user, () => button('Retype title & description'))
    expect(screen.getByLabelText('Title')).toHaveFocus()
    await user.keyboard('!')
    await press(user, () => button(end))
    await waitFor(() => expect(card()).toHaveAccessibleName('Card #1'))
    await waitFor(() => expect(card()).toHaveFocus())
  })

  test('typing a new card in an empty drawer: the focus goes to the new card', async () => {
    const user = await openCatalogue()
    await press(user, () => within(screen.getByRole('navigation', { name: 'Drawers' })).getByRole('button', { name: /^Doing/ }))
    await press(user, () => button('Type a new card'))
    await user.keyboard('Buy a lamp.{Enter}')
    await waitFor(() => expect(card()).toHaveAccessibleName('Card #3'))
    await waitFor(() => expect(card()).toHaveFocus())
  })

  test('editing a pencil note: the focus goes to the back of the card', async () => {
    const user = await openCatalogue()
    await press(user, () => button('Turn'))
    await screen.findByText('linseed oil')
    await press(user, () => button('Edit'))
    await press(user, () => button('Cancel'))
    expect(card()).toHaveAccessibleName('Card #1, back')
    expect(card()).toHaveFocus()
  })
})
