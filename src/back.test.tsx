import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn as logInAsAda } from './test/logIn'

async function logIn() {
  const user = await logInAsAda()
  await screen.findByRole('heading', { level: 1 })
  return user
}
type User = Awaited<ReturnType<typeof logIn>>

const card = () => screen.getByRole('article')
const notes = () => within(screen.getByRole('list', { name: 'Pencil notes' }))
const tabs = () => within(screen.getByRole('navigation', { name: 'Cards in this drawer' }))
const drawers = () => within(screen.getByRole('navigation', { name: 'Drawers' }))
const day = (n: number) => `2026-0${1 + Math.floor((n - 1) / 28)}-${String(((n - 1) % 28) + 1).padStart(2, '0')}T12:00:00Z`

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      {
        title: 'Inbox',
        tasks: [
          {
            title: 'Back up the old laptop.',
            created: '2026-03-14T12:00:00Z',
            updated: '2026-09-02T12:00:00Z',
            description: '<p>Before it goes on the classifieds. <a href="https://example.org">Checklist</a></p>',
            comments: [
              { comment: '<p>check the <strong>photos</strong> folder twice</p>', created: '2026-04-01T12:00:00Z' },
              { comment: '<p>one</p><p>two</p><p>three</p><p>four</p><p>five</p><p>six</p>', created: '2026-05-01T12:00:00Z' },
              { comment: '<p>done with the NAS<img src="x" onerror="window.__hacked = 1"></p><script>window.__hacked = 2</script>', created: '2026-06-01T12:00:00Z' },
            ],
          },
          { title: 'Oil the cutting boards.' },
          { title: 'Read every note.', comments: Array.from({ length: 60 }, (_, i) => ({ comment: `<p>note ${i + 1}</p>`, created: day(i + 1) })) },
        ],
      },
      { title: 'Done', tasks: [{ title: 'Descale the kettle.', created: '2026-01-05T12:00:00Z', updated: '2026-11-30T12:00:00Z', done_at: '2026-11-30T12:00:00Z' }] },
    ],
  })
})

async function turnOver(user: User) {
  await user.click(screen.getByRole('button', { name: 'Turn over' }))
  await screen.findByRole('article', { name: /, back$/ })
}

describe('turning the card over', () => {
  test('Turn over shows the back, “Card #index”, and Front turns it back again', async () => {
    render(<App />)
    const user = await logIn()

    await turnOver(user)
    expect(card()).toHaveAccessibleName('Card #1, back')
    expect(within(card()).getByRole('heading', { name: 'Card #1' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Front' }))
    expect(card()).toHaveAccessibleName('Card #1')
    expect(card()).toHaveTextContent('Back up the old laptop.')
  })

  test('a tap on the card turns it over and back; taps on its controls never do', async () => {
    render(<App />)
    const user = await logIn()

    await user.pointer({ keys: '[TouchA]', target: within(card()).getByRole('combobox', { name: /Priority/ }) })
    await user.pointer({ keys: '[TouchA]', target: within(card()).getByRole('link', { name: 'Checklist' }) })
    expect(card()).toHaveAccessibleName('Card #1')

    await user.pointer({ keys: '[TouchA]', target: within(card()).getByText('Back up the old laptop.') })
    expect(await screen.findByRole('article', { name: 'Card #1, back' })).toBeInTheDocument()

    await user.pointer({ keys: '[TouchA]', target: within(card()).getByRole('button', { name: 'read more' }) })
    expect(card()).toHaveAccessibleName('Card #1, back')

    await user.pointer({ keys: '[TouchA]', target: within(card()).getByRole('heading', { name: 'Card #1' }) })
    expect(card()).toHaveAccessibleName('Card #1')
  })

  test('a mouse click on the card doesn’t turn it: on a desk, Turn over does', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(within(card()).getByText('Back up the old laptop.'))
    expect(card()).toHaveAccessibleName('Card #1')
  })

  test('going to another card shows its front', async () => {
    render(<App />)
    const user = await logIn()
    await turnOver(user)

    await user.click(screen.getByRole('button', { name: 'Next card' }))

    expect(card()).toHaveAccessibleName('Card #2')
    expect(screen.getByRole('button', { name: 'Turn over' })).toBeInTheDocument()
  })
})

describe('the back', () => {
  test('shows the date stamps received and last changed; completed only once set', async () => {
    render(<App />)
    const user = await logIn()
    await turnOver(user)

    const stamps = within(within(card()).getByRole('list', { name: 'Date stamps' }))
    expect(stamps.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Received14 MAR 2026', 'Last changed02 SEP 2026'])

    await user.click(screen.getByRole('button', { name: 'Front' }))
    await user.click(drawers().getByRole('button', { name: /^Done/ }))
    await turnOver(user)
    expect(within(within(card()).getByRole('list', { name: 'Date stamps' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Received05 JAN 2026',
      'Last changed30 NOV 2026',
      'Completed30 NOV 2026',
    ])
  })

  test('shows every pencil note, newest first, handwritten with its date, as safe HTML', async () => {
    render(<App />)
    const user = await logIn()
    await turnOver(user)

    const items = await notes().findAllByRole('listitem')
    expect(items.map((li) => within(li).getByTestId('note-date').textContent)).toEqual(['01 JUN 2026', '01 MAY 2026'])
    expect(items[0]).toHaveTextContent('done with the NAS')
    expect((window as { __hacked?: number }).__hacked).toBeUndefined()
    expect(card().querySelector('script')).toBeNull()

    // The long note fills the back; the oldest note is on the continuation card.
    await user.click(screen.getByRole('button', { name: 'Next continuation card' }))
    const older = notes().getAllByRole('listitem')
    expect(older.map((li) => within(li).getByTestId('note-date').textContent)).toEqual(['01 APR 2026'])
    expect(within(older[0]).getByText('photos').tagName).toBe('STRONG')
  })

  test('a long note collapses with “read more”, and opens in full', async () => {
    render(<App />)
    const user = await logIn()
    await turnOver(user)

    const longNote = (await notes().findAllByRole('listitem'))[1]
    const more = within(longNote).getByRole('button', { name: 'read more' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(within(longNote).queryByRole('button', { name: 'read more' })).toBeInTheDocument()
    expect(within(notes().getAllByRole('listitem')[0]).queryByRole('button', { name: 'read more' })).not.toBeInTheDocument()

    await user.click(more)
    expect(within(longNote).getByRole('button', { name: 'show less' })).toHaveAttribute('aria-expanded', 'true')
  })

  test('a card without notes says “no notes yet”', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(tabs().getByRole('button', { name: /Oil the cutting/ }))
    await turnOver(user)

    expect(await within(card()).findByText('no notes yet')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Pencil notes' })).not.toBeInTheDocument()
  })

  test('notes that don’t fit go on continuation cards, turned with ‹ › and “Card n of m”; all notes are read', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(tabs().getByRole('button', { name: /Read every note/ }))
    await turnOver(user)

    expect(await within(card()).findByText('Card 1 of 9')).toBeInTheDocument()
    expect(notes().getAllByRole('listitem').map((li) => li.querySelector('.note-text')?.textContent)).toEqual(['note 60', 'note 59', 'note 58', 'note 57'])
    expect(within(card()).getByRole('list', { name: 'Date stamps' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous continuation card' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Next continuation card' }))
    expect(within(card()).getByText('Card 2 of 9')).toBeInTheDocument()
    expect(notes().getAllByRole('listitem')).toHaveLength(7)
    expect(notes().getAllByRole('listitem')[0]).toHaveTextContent('note 56')
    expect(within(card()).queryByRole('list', { name: 'Date stamps' })).not.toBeInTheDocument()

    for (let i = 0; i < 7; i++) await user.click(screen.getByRole('button', { name: 'Next continuation card' }))
    expect(within(card()).getByText('Card 9 of 9')).toBeInTheDocument()
    expect(notes().getAllByRole('listitem').map((li) => li.querySelector('.note-text')?.textContent)).toEqual(['note 7', 'note 6', 'note 5', 'note 4', 'note 3', 'note 2', 'note 1'])
    expect(screen.getByRole('button', { name: 'Next continuation card' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Previous continuation card' }))
    expect(within(card()).getByText('Card 8 of 9')).toBeInTheDocument()
  })

  test('if the notes can’t be read, the back says so', async () => {
    fake.fail('GET', /\/tasks\/\d+\/comments/, 500)
    render(<App />)
    const user = await logIn()
    await turnOver(user)

    expect(await within(card()).findByText(/^The pencil notes couldn’t be read: Vikunja said: /)).toBeInTheDocument()
    expect(within(card()).getByRole('list', { name: 'Date stamps' })).toBeInTheDocument()
  })
})
