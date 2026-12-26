import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn as logInAsAda } from './test/logIn'

async function logIn() {
  const user = await logInAsAda()
  await screen.findByRole('heading', { level: 1 })
  return user
}

const drawers = () => within(screen.getByRole('navigation', { name: 'Drawers' }))
const tabs = () => within(screen.getByRole('navigation', { name: 'Cards in this drawer' }))
const card = () => screen.getByRole('article')
const header = () => screen.getByTestId('where')

beforeEach(() => {
  fake.clearProjects()
  fake.label('Amateurfunk', '<p>Call number: AFU</p>')
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Inbox', tasks: [{ title: 'Find a replacement for the broken balcony lamp.', labels: ['Home'], created: '2026-11-28T10:00:00Z', updated: '2026-12-01T10:00:00Z' }] },
      {
        title: 'Open',
        tasks: [
          { title: 'Replace the silicone seal around the bathtub.', labels: ['Home'], created: '2026-03-14T10:00:00Z', updated: '2026-09-02T10:00:00Z' },
          { title: 'Build a dipole antenna.', labels: ['Amateurfunk'] },
          { title: 'Sort the drawer of old cables.' },
        ],
      },
      { title: 'Doing', tasks: ['Rip the remaining CDs to FLAC.'] },
      { title: 'Done', tasks: [] },
    ],
  })
  fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle three balls.'] }] })
})

describe('browsing a drawer', () => {
  test('after login the first drawer is open at its first card', async () => {
    render(<App />)
    await logIn()

    expect(drawers().getByRole('button', { name: /Inbox/ })).toHaveAttribute('aria-current', 'true')
    expect(header()).toHaveTextContent('Inbox drawer · Card 1 of 1')
    expect(card()).toHaveTextContent('Find a replacement for the broken balcony lamp.')
  })

  test('clicking a drawer front opens it at its first card', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(drawers().getByRole('button', { name: /Open/ }))

    expect(drawers().getByRole('button', { name: /Open/ })).toHaveAttribute('aria-current', 'true')
    expect(drawers().getByRole('button', { name: /Inbox/ })).not.toHaveAttribute('aria-current')
    expect(header()).toHaveTextContent('Open drawer · Card 1 of 3')
    expect(card()).toHaveTextContent('Replace the silicone seal around the bathtub.')
  })

  test('Next and Previous move through the drawer and wrap around at both ends', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(drawers().getByRole('button', { name: /Open/ }))
    const next = screen.getByRole('button', { name: 'Next card' })
    const previous = screen.getByRole('button', { name: 'Previous card' })

    await user.click(next)
    expect(card()).toHaveTextContent('Build a dipole antenna.')
    await user.click(next)
    expect(header()).toHaveTextContent('Card 3 of 3')
    await user.click(next)
    expect(card()).toHaveTextContent('Replace the silicone seal around the bathtub.')
    await user.click(previous)
    expect(card()).toHaveTextContent('Sort the drawer of old cables.')
  })

  test('the card tabs show card number and short title, and a tab jumps to its card', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(drawers().getByRole('button', { name: /Open/ }))

    expect(tabs().getAllByRole('button').map((t) => t.textContent)).toEqual([
      '#2Replace the silicone…',
      '#3Build a dipole anten…',
      '#4Sort the drawer of o…',
    ])
    await user.click(tabs().getByRole('button', { name: /#4/ }))

    expect(card()).toHaveTextContent('Sort the drawer of old cables.')
    expect(tabs().getByRole('button', { name: /#4/ })).toHaveAttribute('aria-current', 'true')
  })

  test('the current tab is scrolled into view when the card changes', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')
    render(<App />)
    const user = await logIn()
    await user.click(drawers().getByRole('button', { name: /Open/ }))
    scrolled.mockClear()

    await user.click(screen.getByRole('button', { name: 'Next card' }))

    expect(scrolled.mock.contexts.at(-1)).toBe(tabs().getByRole('button', { name: /#3/ }))
  })

  test('an empty drawer shows the empty card', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(drawers().getByRole('button', { name: /Done/ }))

    expect(header()).toHaveTextContent('Done drawer · Empty drawer')
    expect(screen.getByText('This drawer is empty.')).toBeInTheDocument()
    expect(screen.getByText('nothing filed here yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next card' })).not.toBeInTheDocument()
  })
})

describe('the front of a card', () => {
  test('shows the call number, with the card number only in it, the title and the stamp', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(drawers().getByRole('button', { name: /Open/ }))

    expect(card()).toHaveAccessibleName('Card #2')
    expect(within(card()).getByText(/^HOME 2 R\d+$/)).toBeInTheDocument()
    expect(within(card()).queryByText('#2')).not.toBeInTheDocument()
    expect(within(card()).getByText('Replace the silicone seal around the bathtub.')).toBeInTheDocument()
    expect(within(card()).getByTestId('stamp')).toHaveTextContent('Shelved02 SEP 2026')
  })

  test('the call number uses a short form set in the label', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(drawers().getByRole('button', { name: /Open/ }))
    await user.click(screen.getByRole('button', { name: 'Next card' }))

    expect(within(card()).getByText(/^AFU 3 B\d+$/)).toBeInTheDocument()
  })

  test('a card without a label has the call number prefix GEN', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(drawers().getByRole('button', { name: /Open/ }))
    await user.click(tabs().getByRole('button', { name: /#4/ }))

    expect(within(card()).getByText(/^GEN 4 S\d+$/)).toBeInTheDocument()
  })

  test('a card in the default drawer is stamped Received with the date received', async () => {
    render(<App />)
    await logIn()

    expect(within(card()).getByTestId('stamp')).toHaveTextContent('Received28 NOV 2026')
  })
})

describe('switching cabinets', () => {
  test('the name plate switches to another cabinet and opens its first drawer', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(drawers().getByRole('button', { name: /Open/ }))

    await user.click(within(screen.getByRole('group', { name: 'Cabinets' })).getByRole('button', { name: 'Dropped' }))

    expect(await screen.findByRole('heading', { name: 'Dropped' })).toBeInTheDocument()
    expect(header()).toHaveTextContent('Dropped drawer · Card 1 of 1')
    expect(card()).toHaveTextContent('Learn to juggle three balls.')
  })

  test('every cabinet is offered, not just two', async () => {
    fake.addProject({ title: 'Workshop' })
    render(<App />)
    await logIn()

    const plates = within(screen.getByRole('group', { name: 'Cabinets' })).getAllByRole('button')
    expect(plates.map((p) => p.textContent)).toEqual(['Board', 'Dropped', 'Workshop'])
    expect(plates[0]).toHaveAttribute('aria-pressed', 'true')
  })

  test('with a single cabinet there is nothing to switch to', async () => {
    fake.clearProjects()
    fake.addProject({ title: 'Only one' })
    render(<App />)
    await logIn()

    expect(screen.queryByRole('group', { name: 'Cabinets' })).not.toBeInTheDocument()
  })
})
