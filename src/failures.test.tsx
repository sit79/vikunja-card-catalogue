import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'
import type { VikunjaClient } from './vikunja/client'

type User = Awaited<ReturnType<typeof logIn>>
type How = 'network' | 500

/** What happens when one of the client's calls fails. */
interface Row {
  /** The call to Vikunja that fails. */
  fails: [method: string, path: RegExp]
  /** The call is made while the catalogue opens, not from a card. */
  opening?: true
  /** From the card on view (or, when opening, from the start), leads to the call. */
  act(user: User): Promise<unknown>
  /** What the user is told, given the reason. */
  says?(reason: string): string
  /** For a failure that has no message of its own: what the user sees instead. */
  shows?(): Promise<unknown>
}

const LAMP = 'Fix the balcony lamp.'
const NOTE = 'ask the neighbours first'

const card = () => within(screen.getByRole('article'))
const press = (user: User, name: string) => user.click(screen.getByRole('button', { name }))
const pick = (user: User, field: string, option: string) => user.selectOptions(screen.getByRole('combobox', { name: field }), option)

async function turnOver(user: User) {
  await press(user, 'Turn over')
  await screen.findByRole('list', { name: 'Pencil notes' })
}

async function saveWithLabel(user: User, typed: string, option: string) {
  await press(user, 'Retype title & description')
  await press(user, 'Take the label “Home” off')
  await user.type(card().getByRole('combobox', { name: 'Label' }), typed)
  await user.click(await card().findByRole('option', { name: option }))
  await press(user, 'Save card')
}

const NOT_LOADED = 'The catalogue could not be loaded from Vikunja.'

/** Every call the client can make: the type asks for a row when a method is added. */
const rows: Record<keyof VikunjaClient, Row> = {
  login: {
    fails: ['POST', /^\/login$/], opening: true,
    act: () => logIn(),
    says: (reason) => (reason.startsWith('Vikunja said') ? 'Vikunja refused the login' : 'Vikunja could not be reached.'),
  },
  refresh: { fails: ['POST', /^\/user\/token\/refresh$/], opening: true, act: async () => {}, says: () => NOT_LOADED },
  currentUser: { fails: ['GET', /^\/user$/], opening: true, act: () => logIn(), says: () => NOT_LOADED },
  listProjects: { fails: ['GET', /^\/projects$/], opening: true, act: () => logIn(), says: () => NOT_LOADED },
  bucketsWithTasks: { fails: ['GET', /\/buckets\/tasks$/], opening: true, act: () => logIn(), says: () => NOT_LOADED },
  buckets: {
    fails: ['GET', /\/buckets$/], opening: true,
    act: () => logIn(),
    // A cabinet whose drawers can't be listed isn't offered for refiling; the catalogue opens all the same.
    shows: async () => {
      expect(await screen.findByRole('group', { name: 'Refile to a drawer in “Board”' })).toBeInTheDocument()
      expect(screen.queryByRole('group', { name: 'Refile to a drawer in “Garden”' })).not.toBeInTheDocument()
    },
  },
  logout: { fails: ['POST', /^\/logout$/], act: (user) => press(user, 'Log out'), says: (reason) => `Not logged out: ${reason}. You are still logged in.` },
  attachment: {
    fails: ['GET', /\/attachments\/\d+$/],
    act: (user) => pick(user, 'Priority', 'Medium'),
    // The image's alt text stands in for it.
    shows: async () => {
      await waitFor(() => expect(fake.requests.some((r) => r.path.includes('/attachments/'))).toBe(true))
      expect(card().getByRole('img', { name: 'The lamp' })).not.toHaveAttribute('src')
    },
  },
  patchTask: { fails: ['PATCH', /^\/tasks\/\d+$/], act: (user) => pick(user, 'Priority', 'Medium'), says: (reason) => `Priority not changed: ${reason}.` },
  moveToBucket: { fails: ['PUT', /\/buckets\/\d+\/tasks$/], act: (user) => press(user, 'Doing'), says: (reason) => `Card not refiled: ${reason}.` },
  task: {
    fails: ['GET', /^\/tasks\/\d+$/],
    act: (user) => saveWithLabel(user, 'Gard', 'Garden'),
    says: (reason) => `Card not retyped: ${reason}.`,
  },
  createTask: {
    fails: ['POST', /^\/projects\/\d+\/tasks$/],
    act: async (user) => {
      await press(user, 'Type a new card')
      await user.type(card().getByRole('textbox', { name: 'Title' }), 'Descale the kettle.')
      await press(user, 'Save card')
    },
    says: (reason) => `Card not typed: ${reason}.`,
  },
  labels: {
    fails: ['GET', /^\/labels$/],
    act: async (user) => {
      await press(user, 'Retype title & description')
      await press(user, 'Take the label “Home” off')
    },
    says: () => 'Your labels couldn’t be read from Vikunja; click the field again to retry.',
  },
  createLabel: {
    fails: ['POST', /^\/labels$/],
    act: (user) => saveWithLabel(user, 'Kitchen', 'New label: Kitchen'),
    says: (reason) => `Card not retyped: ${reason}.`,
  },
  removeLabelFromTask: {
    fails: ['DELETE', /^\/tasks\/\d+\/labels\/\d+$/],
    act: (user) => saveWithLabel(user, 'Gard', 'Garden'),
    says: (reason) => `Card not retyped: ${reason}.`,
  },
  addLabelToTask: {
    fails: ['POST', /^\/tasks\/\d+\/labels$/],
    act: (user) => saveWithLabel(user, 'Gard', 'Garden'),
    says: (reason) => `“Home” taken off, but “Garden” not put on: ${reason}.`,
  },
  comments: { fails: ['GET', /^\/tasks\/\d+\/comments$/], act: (user) => press(user, 'Turn over'), says: (reason) => `The pencil notes couldn’t be read: ${reason}.` },
  comment: {
    fails: ['GET', /^\/tasks\/\d+\/comments\/\d+$/],
    act: async (user) => {
      await turnOver(user)
      await press(user, 'Cross out')
    },
    says: (reason) => `Pencil note not crossed out: ${reason}.`,
  },
  addComment: {
    fails: ['POST', /^\/tasks\/\d+\/comments$/],
    act: async (user) => {
      await turnOver(user)
      await user.type(screen.getByRole('textbox', { name: 'Add a pencil note' }), 'Bulb is E27')
      await press(user, 'Add')
    },
    says: (reason) => `Pencil note not added: ${reason}.`,
  },
  updateComment: {
    fails: ['PATCH', /^\/tasks\/\d+\/comments\/\d+$/],
    act: async (user) => {
      await turnOver(user)
      await press(user, 'Cross out')
    },
    says: (reason) => `Pencil note not crossed out: ${reason}.`,
  },
}

/** Calls that also fail somewhere their method's row doesn't go. */
const alsoFromACard: Record<string, Row> = {
  'bucketsWithTasks, looking up a related card': {
    fails: ['GET', /\/buckets\/tasks$/],
    act: (user) => press(user, 'Garden #1: Mulch the roses.'),
    says: (reason) => `Card Garden #1 not looked up: ${reason}.`,
  },
}

const cases = Object.entries({ ...rows, ...alsoFromACard }).flatMap(([name, row]) => ([
  [name, 'the network is down', 'network', 'Vikunja can’t be reached', row],
  [name, 'the server fails', 500, 'Vikunja said: failed by the fake Vikunja (500)', row],
] as [string, string, How, string, Row][]))

const whereAmI = () => screen.getByTestId('where')

async function expectTold({ says, shows }: Row, reason: string) {
  // Exactly one of the two, so that no row can pass without checking anything.
  expect([says, shows].filter(Boolean)).toHaveLength(1)
  if (says) expect(await screen.findByText((text) => text.includes(says(reason)))).toBeInTheDocument()
  await shows?.()
}

beforeEach(() => {
  fake.clearProjects()
  fake.label('Garden')
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Open', tasks: ['Oil the cutting boards.', { title: LAMP, labels: ['Home'], comments: [{ comment: `<p>${NOTE}</p>`, created: '2026-11-02T12:00:00Z' }] }] },
      { title: 'Doing' },
    ],
  })
  fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds', tasks: ['Mulch the roses.'] }] })
  fake.relate(LAMP, 'related', 'Mulch the roses.')
  const lamp = fake.task(LAMP)
  lamp.description = `<p><img src="http://vikunja.example/api/v2/tasks/${lamp.id}/attachments/${fake.addAttachment(lamp.id, 'lamp.png')}" alt="The lamp"></p>`
})

describe('a call that fails while the catalogue opens', () => {
  test.each(cases.filter(([, , , , row]) => row.opening))('%s, %s: the user sees it, and it opens once Vikunja answers again', async (_, __, how, reason, row) => {
    if (row === rows.refresh) {
      // Only a session from before is renewed at the start.
      const before = render(<App />)
      await logIn()
      await screen.findByRole('heading', { name: 'Board' })
      before.unmount()
    }
    const [method, path] = row.fails
    fake.fail(method, path, how)
    const { unmount } = render(<App />)

    await row.act(userEvent.setup())

    await expectTold(row, reason)
    fake.stopFailing()
    unmount()
    render(<App />)
    if (row === rows.login) await logIn()
    expect(await screen.findByRole('heading', { name: 'Board' })).toBeInTheDocument()
  })
})

describe('a call that fails from a card', () => {
  test.each(cases.filter(([, , , , row]) => !row.opening))('%s, %s: the user sees it, and the card is still on view', async (_, __, how, reason, row) => {
    render(<App />)
    const user = await logIn()
    await screen.findByRole('heading', { name: 'Board' })
    const [method, path] = row.fails
    fake.fail(method, path, how)
    // Not the drawer's first card, which would also come on view if the place were lost.
    await user.click(screen.getByRole('button', { name: 'Next card' }))
    expect(whereAmI()).toHaveTextContent('Open drawer · Card 2 of 2')

    await row.act(user)

    await expectTold(row, reason)
    expect(whereAmI()).toHaveTextContent('Open drawer · Card 2 of 2')
    // Nothing is left waiting: what was in the typewriter can be put away, and the card is there.
    const cancel = screen.queryByRole('button', { name: 'Cancel' })
    if (cancel) await user.click(cancel)
    const front = screen.queryByRole('button', { name: 'Front' })
    if (front) await user.click(front)
    expect(card().getByText(LAMP)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Doing' })).toBeEnabled()
  })
})
