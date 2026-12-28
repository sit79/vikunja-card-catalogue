import { render, screen, waitFor, within } from '@testing-library/react'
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
const group = (heading: string) => within(panel().getByRole('group', { name: heading }))
const drawers = () => within(screen.getByRole('navigation', { name: 'Drawers' }))
const where = () => screen.getByTestId('where')
/** The names of the date stamps on the back, without their dates. */
const dateStamps = () => within(within(card()).getByRole('list', { name: 'Date stamps' })).getAllByRole('listitem').map((li) => li.textContent!.replace(/\d.*/, ''))
const tabs = () => within(screen.getByRole('navigation', { name: 'Cards in this drawer' }))

let dropped: { id: number }
const withDropped = (username: string) => (username === 'ada' ? dropped.id : null)

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Inbox', tasks: ['Fix the balcony lamp.'] },
      { title: 'Open', tasks: ['Replace the silicone seal.', 'Oil the cutting boards.'] },
      { title: 'Doing', tasks: [] },
      { title: 'Done', tasks: [{ title: 'Descale the kettle.', done_at: '2026-11-30T12:00:00Z' }] },
    ],
  })
  fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds', tasks: ['Mulch the roses.'] }, { title: 'Shed', tasks: [] }] })
  dropped = fake.addProject({
    title: 'Dropped',
    buckets: [{ title: 'Dropped ideas', done: true, tasks: ['Learn to juggle three balls.', { title: 'Paint the fence.', done_at: '2026-10-01T12:00:00Z' }] }],
  })
})

async function openCabinet(user: Awaited<ReturnType<typeof logIn>>, name: string, firstDrawer: string) {
  await user.click(within(screen.getByRole('group', { name: 'Cabinets' })).getByRole('button', { name }))
  await drawers().findByRole('button', { name: new RegExp(`^${firstDrawer}`) })
}

async function openDrawer(user: Awaited<ReturnType<typeof logIn>>, name: string) {
  await user.click(drawers().getByRole('button', { name: new RegExp(`^${name}`) }))
}

describe('the File panel across cabinets', () => {
  test('lists this cabinet’s drawers first, then the other cabinets’; the withdrawal cabinet only as Withdraw', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    expect(panel().getAllByRole('group')).toEqual([
      panel().getByRole('group', { name: 'Refile to a drawer in “Board”' }),
      panel().getByRole('group', { name: 'Refile to a drawer in “Garden”' }),
    ])
    expect(group('Refile to a drawer in “Board”').getAllByRole('button').map((b) => b.textContent)).toEqual(['Inbox', 'Open · here', 'Doing', 'Done'])
    expect(group('Refile to a drawer in “Garden”').getAllByRole('button').map((b) => b.textContent)).toEqual(['Beds', 'Shed'])
    expect(panel().getByRole('button', { name: 'Withdraw to “Dropped”' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete|remove/i })).not.toBeInTheDocument()
  })

  test('without a withdrawal cabinet there is no Withdraw button, and Dropped is a cabinet like any other', async () => {
    render(<App />)
    await logIn()

    expect(panel().queryByRole('button', { name: /Withdraw/ })).not.toBeInTheDocument()
    expect(group('Refile to a drawer in “Dropped”').getAllByRole('button').map((b) => b.textContent)).toEqual(['Dropped ideas'])
  })
})

describe('when drawers can’t be read', () => {
  test('a cabinet whose drawers can’t be read at the start is left out of the File panel; the rest works', async () => {
    const garden = fake.addProject({ title: 'Allotment', buckets: [{ title: 'Plot', tasks: [] }] })
    fake.fail('GET', new RegExp(`/projects/${garden.id}/views/\\d+/buckets$`), 403)
    render(<App withdrawalCabinet={withDropped} />)
    await logIn()

    expect(panel().queryByRole('group', { name: 'Refile to a drawer in “Allotment”' })).not.toBeInTheDocument()
    expect(panel().getByRole('group', { name: 'Refile to a drawer in “Garden”' })).toBeInTheDocument()
  })

  test('refiling within the cabinet on view uses the drawers just read, even if the start couldn’t list them', async () => {
    fake.fail('GET', /\/projects\/\d+\/views\/\d+\/buckets$/, 500)
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()

    await user.click(group('Refile to a drawer in “Board”').getByRole('button', { name: 'Doing' }))

    expect(await screen.findByText('Refiled to Doing.')).toBeInTheDocument()
    expect(fake.whereIs('Fix the balcony lamp.')).toMatchObject({ project: 'Board', bucket: 'Doing' })
  })
})

describe('refiling to another cabinet', () => {
  test('into its default drawer: the card changes cabinet, gets a new card number, and the next card comes forward', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(group('Refile to a drawer in “Garden”').getByRole('button', { name: 'Beds' }))

    expect(await screen.findByText('Refiled to Garden › Beds.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('Oil the cutting boards.')
    expect(where()).toHaveTextContent('Open drawer · Card 1 of 1')
    expect(fake.whereIs('Replace the silicone seal.')).toEqual({ project: 'Garden', bucket: 'Beds', index: 2, done: false })
    expect(fake.writes.map((w) => [w.method, w.body])).toEqual([['PATCH', { project_id: expect.any(Number) }]])

    await openCabinet(user, 'Garden', 'Beds')
    expect(drawers().getByRole('button', { name: /^Beds/ })).toHaveTextContent('2 cards')
    await user.click(tabs().getByRole('button', { name: /Replace the silicone/ }))
    expect(card()).toHaveAccessibleName('Card #2')
    expect(within(card()).getByText(/^GEN 2 /)).toBeInTheDocument()
  })

  test('into another drawer: the card changes cabinet, then drawer', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(group('Refile to a drawer in “Garden”').getByRole('button', { name: 'Shed' }))

    expect(await screen.findByText('Refiled to Garden › Shed.')).toBeInTheDocument()
    expect(fake.whereIs('Replace the silicone seal.')).toEqual({ project: 'Garden', bucket: 'Shed', index: 2, done: false })
    expect(fake.writes.map((w) => w.method)).toEqual(['PATCH', 'PUT'])
  })

  test.each([
    [500, 'Vikunja said: failed by the fake Vikunja (500)'],
    [403, 'you don’t have permission to change this card'],
  ])('if the drawer can’t be changed after the cabinet (%i), the slip says where the card is', async (status, reason) => {
    fake.fail('PUT', /\/buckets\/\d+\/tasks$/, status)
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(group('Refile to a drawer in “Garden”').getByRole('button', { name: 'Shed' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(`Refiled to Garden › Beds, but not into Shed: ${reason}.`)
    expect(fake.whereIs('Replace the silicone seal.')).toMatchObject({ project: 'Garden', bucket: 'Beds' })
    expect(card()).toHaveTextContent('Oil the cutting boards.')
  })
})

describe('withdrawing', () => {
  test('withdrawing a card puts it in the withdrawal cabinet’s drawer and stamps it WITHDRAWN', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openDrawer(user, 'Open')

    await user.click(panel().getByRole('button', { name: 'Withdraw to “Dropped”' }))

    expect(await screen.findByText('Withdrawn to Dropped.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('Oil the cutting boards.')
    expect(fake.whereIs('Replace the silicone seal.')).toEqual({ project: 'Dropped', bucket: 'Dropped ideas', index: 3, done: false })

    await openCabinet(user, 'Dropped', 'Dropped ideas')
    expect(drawers().getByRole('button', { name: /^Dropped ideas/ })).toHaveTextContent('3 cards')
    await user.click(tabs().getByRole('button', { name: /Replace the silicone/ }))
    expect(card()).toHaveTextContent('Replace the silicone seal.')
    expect(card()).toHaveAccessibleName('Card #3')
    expect(screen.getByTestId('stamp')).toHaveTextContent('Withdrawn')
    expect(screen.getByTestId('stamp')).toHaveClass('stamp-withdrawn')
  })

  // The withdrawal cabinet's only drawer is also its done drawer, so Vikunja also gives a card that isn't done a completion date there.
  test.each([
    ['a card that isn’t done has no Completed date stamp once it is withdrawn', 'Open', 'Replace the silicone seal.', ['Received', 'Last changed']],
    ['a done card keeps its Completed date stamp', 'Done', 'Descale the kettle.', ['Received', 'Last changed', 'Completed']],
  ])('%s', async (_, drawer, title, stamps) => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openDrawer(user, drawer)
    await user.click(panel().getByRole('button', { name: 'Withdraw to “Dropped”' }))
    await screen.findByText('Withdrawn to Dropped.')
    expect(fake.task(title).done_at).not.toMatch(/^0001-/)

    await openCabinet(user, 'Dropped', 'Dropped ideas')
    await user.click(tabs().getByRole('button', { name: new RegExp(title.slice(0, 12)) }))
    await user.click(screen.getByRole('button', { name: 'Turn' }))

    expect(dateStamps()).toEqual(stamps)
  })

  test('nor has it one once it is restored, although Vikunja keeps the date', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openDrawer(user, 'Open')
    await user.click(panel().getByRole('button', { name: 'Withdraw to “Dropped”' }))
    await screen.findByText('Withdrawn to Dropped.')
    await openCabinet(user, 'Dropped', 'Dropped ideas')
    await user.click(tabs().getByRole('button', { name: /Replace the/ }))
    await user.click(group('Restore to a drawer in “Board”').getByRole('button', { name: 'Inbox' }))
    await screen.findByText('Restored to Board › Inbox.')
    expect(fake.whereIs('Replace the silicone seal.')).toMatchObject({ project: 'Board', bucket: 'Inbox', done: false })
    expect(fake.task('Replace the silicone seal.').done_at).not.toMatch(/^0001-/)

    await openCabinet(user, 'Board', 'Inbox')
    await user.click(tabs().getByRole('button', { name: /Replace the/ }))
    await user.click(screen.getByRole('button', { name: 'Turn' }))

    expect(dateStamps()).toEqual(['Received', 'Last changed'])
  })

  test('a done card stays done when it is withdrawn, as Vikunja keeps it', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openDrawer(user, 'Done')

    await user.click(panel().getByRole('button', { name: 'Withdraw to “Dropped”' }))

    await screen.findByText('Withdrawn to Dropped.')
    expect(fake.whereIs('Descale the kettle.')).toMatchObject({ project: 'Dropped', done: true })
  })

  test('while the card is on its way, the File panel waits', async () => {
    fake.delay('PATCH', /\/tasks\/\d+$/)
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()

    await user.click(panel().getByRole('button', { name: 'Withdraw to “Dropped”' }))
    expect(panel().getByRole('button', { name: 'Withdraw to “Dropped”' })).toBeDisabled()
    expect(group('Refile to a drawer in “Garden”').getByRole('button', { name: 'Beds' })).toBeDisabled()
    expect(within(screen.getByRole('group', { name: 'Cabinets' })).getByRole('button', { name: 'Garden' })).toBeDisabled()
    fake.release()

    await screen.findByText('Withdrawn to Dropped.')
    expect(fake.writes).toHaveLength(1)
  })

  test('when Vikunja refuses, an error slip says why and the card stays', async () => {
    fake.fail('PATCH', /\/tasks\/\d+$/, 403)
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()

    await user.click(panel().getByRole('button', { name: 'Withdraw to “Dropped”' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Card not withdrawn: you don’t have permission to change this card.')
    expect(card()).toHaveTextContent('Fix the balcony lamp.')
    expect(fake.whereIs('Fix the balcony lamp.')).toMatchObject({ project: 'Board', bucket: 'Inbox' })
  })
})

describe('when a card changes cabinet but not everything else works', () => {
  test('the slip names both the drawer it isn’t in and the drawers that couldn’t be read again', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openCabinet(user, 'Dropped', 'Dropped ideas')
    fake.fail('PUT', /\/buckets\/\d+\/tasks$/, 412)
    fake.fail('GET', /\/buckets\/tasks$/, 'network')

    await user.click(group('Restore to a drawer in “Board”').getByRole('button', { name: 'Open' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Restored to Board › Inbox, but not into Open: the drawer is full; the drawers couldn’t be read again: Vikunja can’t be reached.')
    expect(fake.whereIs('Learn to juggle three balls.')).toMatchObject({ project: 'Board', bucket: 'Inbox' })
  })
})

test('when the session ends halfway through a change, the login card comes instead of a slip', async () => {
  render(<App withdrawalCabinet={withDropped} />)
  const user = await logIn()
  await openCabinet(user, 'Dropped', 'Dropped ideas')
  fake.delay('PUT', /\/buckets\/\d+\/tasks$/)
  await user.click(group('Restore to a drawer in “Board”').getByRole('button', { name: 'Open' }))
  await waitFor(() => expect(fake.writes.map((w) => w.method)).toEqual(['PATCH', 'PUT']))
  fake.expireAccessTokens()
  fake.expireSession()
  fake.release()

  expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

describe('restoring a done card', () => {
  test('into the default drawer: Vikunja puts it in the done drawer, so it is refiled on and is no longer done', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openCabinet(user, 'Dropped', 'Dropped ideas')
    await user.click(tabs().getByRole('button', { name: /Paint the fence/ }))

    await user.click(group('Restore to a drawer in “Board”').getByRole('button', { name: 'Inbox' }))

    expect(await screen.findByText('Restored to Board › Inbox.')).toBeInTheDocument()
    expect(fake.whereIs('Paint the fence.')).toMatchObject({ project: 'Board', bucket: 'Inbox', done: false })
    expect(fake.writes.map((w) => w.method)).toEqual(['PATCH', 'PUT'])
  })

  test('into the done drawer: changing cabinet is enough, and it stays done', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openCabinet(user, 'Dropped', 'Dropped ideas')
    await user.click(tabs().getByRole('button', { name: /Paint the fence/ }))

    await user.click(group('Restore to a drawer in “Board”').getByRole('button', { name: 'Done' }))

    expect(await screen.findByText('Restored to Board › Done.')).toBeInTheDocument()
    expect(fake.whereIs('Paint the fence.')).toMatchObject({ project: 'Board', bucket: 'Done', done: true })
    expect(fake.writes.map((w) => w.method)).toEqual(['PATCH'])
  })
})

describe('restoring', () => {
  test('a withdrawn card offers the drawers of all other cabinets and no Withdraw', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openCabinet(user, 'Dropped', 'Dropped ideas')

    expect(panel().getAllByRole('group')).toEqual([
      panel().getByRole('group', { name: 'Restore to a drawer in “Board”' }),
      panel().getByRole('group', { name: 'Restore to a drawer in “Garden”' }),
    ])
    expect(panel().queryByText(/· here/)).not.toBeInTheDocument()
    expect(panel().queryByRole('button', { name: /Withdraw/ })).not.toBeInTheDocument()
  })

  test('restoring a card puts it back in the chosen drawer with a new card number', async () => {
    render(<App withdrawalCabinet={withDropped} />)
    const user = await logIn()
    await openCabinet(user, 'Dropped', 'Dropped ideas')

    await user.click(group('Restore to a drawer in “Board”').getByRole('button', { name: 'Open' }))

    expect(await screen.findByText('Restored to Board › Open.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('Paint the fence.')
    expect(fake.whereIs('Learn to juggle three balls.')).toEqual({ project: 'Board', bucket: 'Open', index: 5, done: false })

    await openCabinet(user, 'Board', 'Inbox')
    await openDrawer(user, 'Open')
    expect(drawers().getByRole('button', { name: /^Open/ })).toHaveTextContent('3 cards')
    await user.click(tabs().getByRole('button', { name: /Learn to juggle/ }))
    expect(card()).toHaveTextContent('Learn to juggle three balls.')
    expect(card()).toHaveAccessibleName('Card #5')
    expect(screen.getByTestId('stamp')).toHaveTextContent('Shelved')
  })
})
