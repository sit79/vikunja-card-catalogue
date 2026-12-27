import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'
import { onItsSide, onPhone } from './test/media'

const button = (name: string) => screen.getByRole('button', { name })
const knob = () => button('Cabinets and log out')
const queryKnob = () => screen.queryByRole('button', { name: 'Cabinets and log out' })
const sheet = () => within(screen.getByRole('dialog', { name: 'Cabinets and log out' }))
const buttonsIn = (element: HTMLElement) => within(element).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)

/** The app on a phone, at card #1 of the cabinet Board. */
async function openCatalogue() {
  render(<App />)
  const user = await logIn()
  await screen.findByRole('article')
  return user
}

beforeEach(() => {
  onPhone()
  fake.clearProjects()
  fake.addProject({ title: 'Board', buckets: [{ title: 'Open', tasks: ['Oil the cutting boards.'] }] })
  fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle.'] }] })
})

describe('the knob', () => {
  test('is in the middle of the bottom bar, and nothing else on the main screen switches cabinets or logs out', async () => {
    await openCatalogue()

    expect(buttonsIn(knob().parentElement!)).toEqual(['Previous card', 'Turn', 'Cabinets and log out', 'File', 'Next card'])
    expect(screen.queryByRole('group', { name: 'Cabinets' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
  })

  test('a screen reader still hears the cabinet’s name and which card this is', async () => {
    await openCatalogue()

    expect(screen.getByRole('heading', { level: 1, name: 'Board' })).toBeInTheDocument()
    expect(screen.getByText('Open drawer · Card 1 of 1')).toBeInTheDocument()
  })

  test('has the nine stars of Leo punched into it, which a screen reader doesn’t mention', async () => {
    await openCatalogue()

    const stars = knob().querySelector('svg')!
    expect(stars).toHaveAttribute('aria-hidden', 'true')
    expect(stars.querySelectorAll('.star')).toHaveLength(9)
    expect(knob()).toHaveAccessibleName('Cabinets and log out')
  })

  test('isn’t there on the desktop, where the header has the cabinets and Log out', async () => {
    onItsSide()
    await openCatalogue()

    expect(queryKnob()).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Cabinets' })).toBeInTheDocument()
    expect(button('Log out')).toBeInTheDocument()
  })
})

describe('the cabinet sheet', () => {
  test('has the name plate, the cabinets with the open one marked, Log out and Close', async () => {
    const user = await openCatalogue()
    await user.click(knob())

    expect(sheet().getByRole('heading', { name: 'Board' })).toBeInTheDocument()
    expect(buttonsIn(screen.getByRole('dialog'))).toEqual(['Board', 'Dropped', 'Log out', 'Close'])
    expect(sheet().getByRole('button', { name: 'Board' })).toHaveAttribute('aria-pressed', 'true')
    expect(sheet().getByRole('button', { name: 'Dropped' })).toHaveAttribute('aria-pressed', 'false')
  })

  test('with a single cabinet has no cabinets to choose from', async () => {
    fake.clearProjects()
    fake.addProject({ title: 'Board', buckets: [{ title: 'Open', tasks: ['Oil the cutting boards.'] }] })
    const user = await openCatalogue()
    await user.click(knob())

    expect(buttonsIn(screen.getByRole('dialog'))).toEqual(['Log out', 'Close'])
  })

  test('Close, Escape, a tap beside it or the open cabinet puts it away', async () => {
    const user = await openCatalogue()
    const putAway = [
      () => user.click(sheet().getByRole('button', { name: 'Close' })),
      // What a browser sends to a modal dialog on Escape.
      () => fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true })),
      // A tap on the shade around a modal dialog lands on the dialog itself.
      () => user.click(screen.getByRole('dialog')),
      () => user.click(sheet().getByRole('button', { name: 'Board' })),
    ]
    for (const way of putAway) {
      await user.click(knob())
      await way()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    }
    expect(screen.getByRole('article')).toHaveAccessibleName('Card #1')
  })

  test('another cabinet puts it away and opens that cabinet', async () => {
    const user = await openCatalogue()
    await user.click(knob())
    await user.click(sheet().getByRole('button', { name: 'Dropped' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByText('Learn to juggle.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Dropped' })).toBeInTheDocument()
  })

  test('Log out logs out', async () => {
    const user = await openCatalogue()
    await user.click(knob())
    await user.click(sheet().getByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  test('Log out puts it away, also if Vikunja can’t end the session', async () => {
    fake.fail('POST', /^\/logout$/, 'network')
    const user = await openCatalogue()
    await user.click(knob())
    await user.click(sheet().getByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Not logged out: Vikunja can’t be reached. You are still logged in.')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('its cabinets wait while a change is saved', async () => {
    fake.delay('PATCH', /^\/tasks\/\d+$/)
    const user = await openCatalogue()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'High')
    await user.click(knob())

    expect(sheet().getByRole('button', { name: 'Dropped' })).toBeDisabled()
    fake.release()
    await waitFor(() => expect(sheet().getByRole('button', { name: 'Dropped' })).toBeEnabled())
  })

  test('turning the phone on its side puts it away for good', async () => {
    const user = await openCatalogue()
    await user.click(knob())

    act(onItsSide)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    act(onPhone)
    expect(knob()).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('without a bottom bar the knob is there by itself', () => {
  const logOutWithKnob = async (user: Awaited<ReturnType<typeof logIn>>) => {
    await user.click(knob())
    await user.click(sheet().getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  }

  test('when the catalogue couldn’t be loaded: its sheet has only Log out', async () => {
    fake.fail('GET', /^\/projects$/, 'network')
    render(<App />)
    const user = await logIn()
    await screen.findByText('The catalogue could not be loaded from Vikunja.')

    await user.click(knob())
    expect(buttonsIn(screen.getByRole('dialog'))).toEqual(['Log out', 'Close'])
    expect(sheet().queryByRole('heading')).not.toBeInTheDocument()
    await user.click(sheet().getByRole('button', { name: 'Close' }))
    await logOutWithKnob(user)
  })

  test('while the catalogue is opening', async () => {
    fake.delay('GET', /^\/projects$/)
    render(<App />)
    const user = await logIn()
    await screen.findByText('Opening the catalogue…')

    await waitFor(() => expect(knob()).toBeInTheDocument())
    await logOutWithKnob(user)
    fake.release()
  })

  test('when there are no cabinets', async () => {
    fake.clearProjects()
    render(<App />)
    const user = await logIn()
    await screen.findByText(/^You have no cabinets yet/)

    await logOutWithKnob(user)
  })

  test('in a cabinet without drawers: its sheet leads to the other cabinets', async () => {
    fake.addProject({ title: 'Attic', buckets: [] })
    const user = await openCatalogue()
    await user.click(knob())
    await user.click(sheet().getByRole('button', { name: 'Attic' }))
    await screen.findByRole('heading', { level: 1, name: 'Attic' })
    await waitFor(() => expect(screen.queryByText('Opening the cabinet…')).not.toBeInTheDocument())

    await user.click(knob())
    await user.click(sheet().getByRole('button', { name: 'Board' }))
    expect(await screen.findByText('Oil the cutting boards.')).toBeInTheDocument()
  })
})

test('in an empty drawer the knob works', async () => {
  fake.addProject({ title: 'Attic', buckets: [{ title: 'Trunks', tasks: [] }] })
  const user = await openCatalogue()
  await user.click(knob())
  await user.click(sheet().getByRole('button', { name: 'Attic' }))

  await waitFor(() => expect(button('Turn')).toBeDisabled())
  expect(knob()).toBeEnabled()
})

test('while something is in the typewriter there is no knob', async () => {
  const user = await openCatalogue()
  await user.click(button('File'))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retype card' }))
  expect(queryKnob()).not.toBeInTheDocument()

  await user.click(button('Cancel'))
  expect(knob()).toBeInTheDocument()
})

test('the focus goes back to the knob, also when another cabinet was opened with it', async () => {
  const user = await openCatalogue()
  fake.delay('GET', /\/tasks/)
  knob().focus()
  await user.keyboard('{Enter}')
  act(() => sheet().getByRole('button', { name: 'Dropped' }).focus())
  await user.keyboard('{Enter}')

  await screen.findByText('Opening the cabinet…')
  expect(knob()).toHaveFocus()
  fake.release()
  await screen.findByText('Learn to juggle.')
  expect(knob()).toHaveFocus()
})

test('the focus goes back to the knob when the catalogue opened behind its sheet', async () => {
  fake.delay('GET', /^\/projects$/)
  render(<App />)
  const user = await logIn()
  await waitFor(() => expect(knob()).toBeInTheDocument())
  knob().focus()
  await user.keyboard('{Enter}')
  act(() => sheet().getByRole('button', { name: 'Close' }).focus())
  fake.release()
  await screen.findByRole('article')
  await user.keyboard('{Enter}')

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(knob()).toHaveFocus()
})
