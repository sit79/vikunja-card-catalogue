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

const card = () => screen.getByRole('article')
const panel = () => within(screen.getByRole('complementary', { name: 'File this card' }))
const drawers = () => within(screen.getByRole('navigation', { name: 'Drawers' }))
const where = () => screen.getByTestId('where')

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Inbox', tasks: [] },
      { title: 'Open', tasks: ['Replace the silicone seal.', 'Oil the cutting boards.', 'Sort the old cables.'] },
      { title: 'Doing', tasks: ['Rip the CDs to FLAC.'], limit: 1 },
      { title: 'Done', tasks: [{ title: 'Descale the kettle.', done_at: '2026-11-30T12:00:00Z' }] },
    ],
  })
})

async function openDrawer(user: Awaited<ReturnType<typeof logIn>>, name: string) {
  await user.click(drawers().getByRole('button', { name: new RegExp(`^${name}`) }))
}

describe('refiling within a cabinet', () => {
  test('the File this card panel lists the cabinet’s drawers, the current one as “here”', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    expect(panel().getByText('Refile to a drawer in “Board”')).toBeInTheDocument()
    expect(panel().getAllByRole('button').map((b) => b.textContent)).toEqual(['Inbox', 'Open · here', 'Doing', 'Done', 'Retype title & description', 'Type a new card', 'Find a card'])
    expect(panel().getByRole('button', { name: 'Open · here' })).toHaveAttribute('aria-disabled', 'true')
  })

  test('the current drawer does nothing', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(panel().getByRole('button', { name: 'Open · here' }))

    expect(fake.writes).toEqual([])
    expect(card()).toHaveTextContent('Replace the silicone seal.')
  })

  test('refiling puts the card in the drawer in Vikunja, says so, brings the next card forward and updates the counts', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')
    const seal = fake.task('Replace the silicone seal.')

    await user.click(panel().getByRole('button', { name: 'Inbox' }))

    expect(await screen.findByText('Refiled to Inbox.')).toBeInTheDocument()
    const inbox = fake.buckets.find((b) => b.title === 'Inbox')!
    const kanban = fake.views.find((v) => v.view_kind === 'kanban')!
    expect(fake.writes).toEqual([
      { method: 'PUT', path: `/api/v2/projects/${seal.project_id}/views/${kanban.id}/buckets/${inbox.id}/tasks`, contentType: 'application/json', body: { task_id: seal.id } },
    ])
    expect(fake.task('Replace the silicone seal.').bucket_id).toBe(inbox.id)
    expect(card()).toHaveTextContent('Oil the cutting boards.')
    expect(where()).toHaveTextContent('Open drawer · Card 1 of 2')
    expect(drawers().getByRole('button', { name: /^Inbox/ })).toHaveTextContent('1 card')
    expect(drawers().getByRole('button', { name: /^Open/ })).toHaveTextContent('2 cards')
  })

  test('refiling the last card brings the one before it forward', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')
    await user.click(screen.getByRole('button', { name: 'Previous card' }))
    expect(card()).toHaveTextContent('Sort the old cables.')

    await user.click(panel().getByRole('button', { name: 'Inbox' }))

    await screen.findByText('Refiled to Inbox.')
    expect(card()).toHaveTextContent('Oil the cutting boards.')
    expect(where()).toHaveTextContent('Card 2 of 2')
  })

  test('refiling the only card leaves the drawer empty', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Doing')

    await user.click(panel().getByRole('button', { name: 'Open' }))

    await screen.findByText('Refiled to Open.')
    expect(screen.getByText('This drawer is empty.')).toBeInTheDocument()
  })

  test('refiling into the done drawer completes the card, as Vikunja does; the catalogue never sends done', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(panel().getByRole('button', { name: 'Done' }))
    await screen.findByText('Refiled to Done.')

    expect(fake.task('Replace the silicone seal.').done_at).not.toBe('0001-01-01T00:00:00Z')
    for (const w of fake.writes) {
      expect(w.method).toBe('PUT')
      expect(w.body).not.toHaveProperty('done')
    }
    await openDrawer(user, 'Done')
    await user.click(within(screen.getByRole('navigation', { name: 'Cards in this drawer' })).getByRole('button', { name: /Replace the silicone/ }))
    expect(screen.getByTestId('stamp')).toHaveTextContent('Completed')
  })

  test('refiling out of the done drawer makes the card not done again', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Done')

    await user.click(panel().getByRole('button', { name: 'Open' }))
    await screen.findByText('Refiled to Open.')

    expect(fake.task('Descale the kettle.').done_at).toBe('0001-01-01T00:00:00Z')
  })

  test('while the card is being refiled the panel waits and the card stays', async () => {
    fake.delay('PUT', /\/buckets\/\d+\/tasks$/)
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(panel().getByRole('button', { name: 'Inbox' }))

    expect(card()).toHaveTextContent('Replace the silicone seal.')
    expect(panel().getByRole('button', { name: 'Doing' })).toBeDisabled()
    fake.release()
    expect(await screen.findByText('Refiled to Inbox.')).toBeInTheDocument()
    expect(panel().getByRole('button', { name: 'Doing' })).toBeEnabled()
  })

  test('a refiled card keeps its place in Vikunja’s order, so it can land at the front of its new drawer', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(panel().getByRole('button', { name: 'Done' }))
    await screen.findByText('Refiled to Done.')
    await openDrawer(user, 'Done')

    expect(where()).toHaveTextContent('Done drawer · Card 1 of 2')
    expect(card()).toHaveTextContent('Replace the silicone seal.')
  })

  test('moving on while the refile is on its way: the card you went to stays on view', async () => {
    fake.delay('PUT', /\/buckets\/\d+\/tasks$/)
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(panel().getByRole('button', { name: 'Inbox' }))
    await user.click(screen.getByRole('button', { name: 'Next card' }))
    await user.click(screen.getByRole('button', { name: 'Next card' }))
    expect(card()).toHaveTextContent('Sort the old cables.')
    fake.release()

    await screen.findByText('Refiled to Inbox.')
    expect(card()).toHaveTextContent('Sort the old cables.')
    expect(where()).toHaveTextContent('Open drawer · Card 2 of 2')
  })

  test('opening another drawer while the refile is on its way: that drawer stays open', async () => {
    fake.delay('PUT', /\/buckets\/\d+\/tasks$/)
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(panel().getByRole('button', { name: 'Inbox' }))
    await openDrawer(user, 'Done')
    fake.release()

    await screen.findByText('Refiled to Inbox.')
    expect(where()).toHaveTextContent('Done drawer · Card 1 of 1')
    expect(card()).toHaveTextContent('Descale the kettle.')
  })
})

describe('when the drawers can’t be read again after a refile', () => {
  test('the slip says the card was refiled, but the drawers couldn’t be read again', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')
    fake.fail('GET', /\/buckets\/tasks$/, 'network')

    await user.click(panel().getByRole('button', { name: 'Inbox' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Refiled to Inbox, but the drawers couldn’t be read again: Vikunja can’t be reached.')
    expect(fake.task('Replace the silicone seal.').bucket_id).toBe(fake.buckets.find((b) => b.title === 'Inbox')!.id)
    expect(panel().getByRole('button', { name: 'Doing' })).toBeEnabled()
  })

  test.each([
    [403, 'you don’t have permission to open this cabinet'],
    [404, 'Vikunja no longer has this cabinet'],
  ])('refused with %i, the slip speaks of the cabinet, not of the card', async (status, reason) => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')
    fake.fail('GET', /\/buckets\/tasks$/, status)

    await user.click(panel().getByRole('button', { name: 'Inbox' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(`Refiled to Inbox, but the drawers couldn’t be read again: ${reason}.`)
  })
})

describe('when Vikunja refuses a refile', () => {
  test('a full drawer shows an error slip and leaves the card in place', async () => {
    render(<App />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(panel().getByRole('button', { name: 'Doing' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Card not refiled: the drawer is full.')
    expect(card()).toHaveTextContent('Replace the silicone seal.')
    expect(where()).toHaveTextContent('Open drawer · Card 1 of 3')
    expect(fake.task('Replace the silicone seal.').bucket_id).toBe(fake.buckets.find((b) => b.title === 'Open')!.id)
  })
})
