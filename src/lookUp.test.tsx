import { render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn as logInAsAda } from './test/logIn'

const LAMP = 'Fix the balcony lamp.'
const SEAL = 'Replace the silicone seal.'
const BOARDS = 'Oil the cutting boards.'
const ROSES = 'Mulch the roses.'
const JUGGLE = 'Learn to juggle three balls.'

const card = () => screen.getByRole('article')
const where = () => screen.getByTestId('where')
const cabinet = () => screen.getByRole('heading', { level: 1 })
const related = (name: string) => within(card()).getByRole('button', { name })
const bucketsRead = () => fake.requests.filter((r) => r.path.endsWith('/buckets/tasks')).length

let dropped: { id: number }

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Inbox', tasks: ['Repot the monstera.', LAMP] },
      { title: 'Open', tasks: [SEAL, BOARDS] },
    ],
  })
  fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds', tasks: ['Prune the hedge.'] }, { title: 'Shed', tasks: ['Oil the shears.', ROSES] }] })
  dropped = fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Paint the fence.', JUGGLE] }] })
  fake.relate(LAMP, 'related', BOARDS)
  fake.relate(LAMP, 'blocking', ROSES)
  fake.relate(LAMP, 'related', JUGGLE)
})

/** Logs in and goes to the lamp's card, which isn't the first in its drawer. */
async function atTheLamp() {
  render(<App withdrawalCabinet={(username) => (username === 'ada' ? dropped.id : null)} />)
  const user = await logInAsAda()
  await screen.findByRole('heading', { level: 1 })
  await user.click(screen.getByRole('button', { name: 'Next card' }))
  expect(card()).toHaveTextContent('Cf. #4, Garden #3, #2†.')
  return user
}

/** Refiles a card in Vikunja's own frontend, behind the catalogue's back. */
function moveInVikunja(title: string, project: string, bucket: string, index: number) {
  const { id } = fake.projects.find((p) => p.title === project)!
  const views = fake.views.filter((v) => v.project_id === id).map((v) => v.id)
  Object.assign(fake.task(title), { project_id: id, bucket_id: fake.buckets.find((b) => b.title === bucket && views.includes(b.viewId))!.id, index })
}

describe('looking up a related card', () => {
  test('in another drawer: the drawer opens at that card, which has the focus, and its see-also leads back', async () => {
    const user = await atTheLamp()
    const read = bucketsRead()

    await user.click(related(`#4: ${BOARDS}`))
    expect(where()).toHaveTextContent('Open drawer · Card 2 of 2')
    expect(card()).toHaveTextContent(BOARDS)
    expect(card()).toHaveFocus()

    await user.click(related(`#2: ${LAMP}`))
    expect(where()).toHaveTextContent('Inbox drawer · Card 2 of 2')
    expect(card()).toHaveTextContent(LAMP)
    expect(bucketsRead()).toBe(read)
    expect(fake.writes).toEqual([])
  })

  test('in another cabinet: the cabinet opens at that card, which has the focus, and its see-also leads back', async () => {
    const user = await atTheLamp()

    await user.click(related(`Garden #3: ${ROSES}`))
    expect(await screen.findByRole('article')).toHaveTextContent(ROSES)
    expect(cabinet()).toHaveTextContent('Garden')
    expect(where()).toHaveTextContent('Shed drawer · Card 2 of 2')
    await waitFor(() => expect(card()).toHaveFocus())

    await user.click(related(`Board #2: ${LAMP}`))
    expect(await screen.findByRole('article')).toHaveTextContent(LAMP)
    expect(cabinet()).toHaveTextContent('Board')
    expect(where()).toHaveTextContent('Inbox drawer · Card 2 of 2')
  })

  test('a related card that was retyped is named with its new title', async () => {
    const user = await atTheLamp()
    await user.click(related(`#4: ${BOARDS}`))
    await user.click(screen.getByRole('button', { name: 'Retype title & description' }))
    await user.type(within(card()).getByRole('textbox', { name: 'Title' }), ' Twice.')
    await user.click(screen.getByRole('button', { name: 'Save card' }))
    await screen.findByText('Retyped.')

    await user.click(related(`#2: ${LAMP}`))
    expect(fake.task(`${BOARDS} Twice.`).index).toBe(4)
    expect(related(`#4: ${BOARDS} Twice.`)).toBeInTheDocument()
  })

  test('a withdrawn card opens in the withdrawal cabinet', async () => {
    const user = await atTheLamp()

    await user.click(related(`Dropped #2: ${JUGGLE}`))
    expect(await screen.findByRole('article')).toHaveTextContent(JUGGLE)
    expect(cabinet()).toHaveTextContent('Dropped')
    expect(screen.getByTestId('stamp')).toHaveTextContent('Withdrawn')
  })

  test('the numbers wait while a change is being saved', async () => {
    const user = await atTheLamp()
    fake.delay('PATCH', /^\/tasks\/\d+$/)
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'High')
    expect(related(`#4: ${BOARDS}`)).toBeDisabled()

    fake.release()
    await screen.findByText('Priority set to High.')
    expect(related(`#4: ${BOARDS}`)).toBeEnabled()
  })
})

describe('a related card that was moved in Vikunja meanwhile', () => {
  test('into this cabinet, as a change to the card on view brought to light: its drawers are read again', async () => {
    const user = await atTheLamp()
    moveInVikunja(ROSES, 'Board', 'Open', 5)
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'High')
    await screen.findByText('Priority set to High.')

    await user.click(related(`#5: ${ROSES}`))
    expect(await screen.findByRole('article')).toHaveTextContent(ROSES)
    expect(where()).toHaveTextContent('Open drawer · Card 3 of 3')
  })

  test('out of this cabinet, as a change to the card on view brought to light: not its old copy in the drawers opens', async () => {
    const user = await atTheLamp()
    moveInVikunja(BOARDS, 'Garden', 'Shed', 9)
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'High')
    await screen.findByText('Priority set to High.')

    await user.click(related(`Garden #9: ${BOARDS}`))
    expect(await screen.findByRole('article')).toHaveAccessibleName('Card #9')
    expect(cabinet()).toHaveTextContent('Garden')
    expect(card()).toHaveTextContent(BOARDS)
  })

  test.each([403, 404])('out of a cabinet that can’t be opened any more (%i): it is opened where it is now', async (status) => {
    const user = await atTheLamp()
    moveInVikunja(ROSES, 'Dropped', 'Dropped', 3)
    fake.fail('GET', new RegExp(`^/projects/${fake.projects.find((p) => p.title === 'Garden')!.id}/`), status)

    await user.click(related(`Garden #3: ${ROSES}`))
    expect(await screen.findByRole('article')).toHaveTextContent(ROSES)
    expect(cabinet()).toHaveTextContent('Dropped')
  })

  test('from another cabinet to a third: it is opened where it is now', async () => {
    const user = await atTheLamp()
    moveInVikunja(ROSES, 'Dropped', 'Dropped', 3)

    await user.click(related(`Garden #3: ${ROSES}`))
    expect(await screen.findByRole('article')).toHaveTextContent(ROSES)
    expect(cabinet()).toHaveTextContent('Dropped')
    expect(card()).toHaveAccessibleName('Card #3')
  })

  test('from another cabinet into this one: its drawers are read again', async () => {
    const user = await atTheLamp()
    moveInVikunja(ROSES, 'Board', 'Open', 5)

    await user.click(related(`Garden #3: ${ROSES}`))
    expect(await screen.findByRole('article')).toHaveTextContent(ROSES)
    expect(cabinet()).toHaveTextContent('Board')
    expect(where()).toHaveTextContent('Open drawer · Card 3 of 3')
  })
})

describe('a related card that can’t be looked up', () => {
  /** The user's card is on view as before, with the focus. */
  async function backAtTheLamp() {
    expect(cabinet()).toHaveTextContent('Board')
    expect(where()).toHaveTextContent('Inbox drawer · Card 2 of 2')
    expect(card()).toHaveTextContent(LAMP)
    await waitFor(() => expect(card()).toHaveFocus())
  }

  test('deleted in Vikunja: the slip says so and the card comes back', async () => {
    const user = await atTheLamp()
    fake.tasks = fake.tasks.filter((t) => t.title !== ROSES)
    fake.relations = []

    await user.click(related(`Garden #3: ${ROSES}`))
    expect(await screen.findByRole('alert')).toHaveTextContent('Card Garden #3 not looked up: Vikunja no longer has this card.')
    await backAtTheLamp()
  })

  test('still in Vikunja, but its cabinet is not found: the slip doesn’t say the card is gone', async () => {
    const user = await atTheLamp()
    fake.fail('GET', /\/buckets\/tasks$/, 404)

    await user.click(related(`Garden #3: ${ROSES}`))
    expect(await screen.findByRole('alert')).toHaveTextContent('Card Garden #3 not looked up: it isn’t in any drawer the catalogue can open.')
    await backAtTheLamp()
  })

  test('its cabinet can’t be opened: the slip says why and the card comes back', async () => {
    const user = await atTheLamp()
    fake.fail('GET', /\/buckets\/tasks$/, 403)

    await user.click(related(`Dropped #2: ${JUGGLE}`))
    expect(await screen.findByRole('alert')).toHaveTextContent('Card Dropped #2 not looked up: you don’t have permission to look up this card.')
    await backAtTheLamp()
  })

  // Assumed, not checked: Vikunja still returns a task whose project was archived.
  test('now in a project that isn’t a cabinet (assuming Vikunja still returns the card): the slip says so and the card comes back', async () => {
    fake.addProject({ title: 'Attic', archived: true, buckets: [{ title: 'Boxes' }] })
    const user = await atTheLamp()
    moveInVikunja(ROSES, 'Attic', 'Boxes', 1)

    await user.click(related(`Garden #3: ${ROSES}`))
    expect(await screen.findByRole('alert')).toHaveTextContent('Card Garden #3 not looked up: it isn’t in any drawer the catalogue can open.')
    await backAtTheLamp()
  })

  test('another cabinet opened meanwhile: the user stays there', async () => {
    const user = await atTheLamp()
    fake.delay('GET', new RegExp(`^/projects/${fake.projects.find((p) => p.title === 'Garden')!.id}/`))
    await user.click(related(`Garden #3: ${ROSES}`))
    await user.click(within(screen.getByRole('group', { name: 'Cabinets' })).getByRole('button', { name: 'Dropped' }))
    expect(await screen.findByRole('article')).toHaveTextContent('Paint the fence.')

    fake.release()
    // The answer for Garden has come by the time a later call is answered.
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'Low')
    await screen.findByText('Priority set to Low.')
    expect(cabinet()).toHaveTextContent('Dropped')
    expect(card()).toHaveTextContent('Paint the fence.')
  })

  test('another cabinet opened meanwhile, and the look-up fails: the user stays there, without a slip', async () => {
    const user = await atTheLamp()
    const garden = new RegExp(`^/projects/${fake.projects.find((p) => p.title === 'Garden')!.id}/`)
    fake.delay('GET', garden)
    await user.click(related(`Garden #3: ${ROSES}`))
    await user.click(within(screen.getByRole('group', { name: 'Cabinets' })).getByRole('button', { name: 'Dropped' }))
    expect(await screen.findByRole('article')).toHaveTextContent('Paint the fence.')

    fake.fail('GET', garden, 500)
    fake.release()
    // The refusal for Garden has come by the time a later call is answered.
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'Low')
    await screen.findByText('Priority set to Low.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(cabinet()).toHaveTextContent('Dropped')
    expect(card()).toHaveTextContent('Paint the fence.')
  })
})
