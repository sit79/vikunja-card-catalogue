import { render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'

const LAMP = 'Find a replacement for the broken balcony lamp.'
const SEAL = 'Replace the silicone seal around the bathtub.'
const NEW = 'Descale the kettle.'

const card = () => screen.getByRole('article')
const title = () => within(card()).getByRole('textbox', { name: 'Title' })
const description = () => within(card()).getByRole('textbox', { name: 'Description' })
const save = () => within(card()).getByRole('button', { name: 'Save card' })
const typeNew = () => screen.getByRole('button', { name: 'Type a new card' })
const drawer = (name: string) => within(screen.getByRole('navigation', { name: 'Drawers' })).getByRole('button', { name: new RegExp(`^${name}`) })
const writes = () => fake.writes.map(({ method, path, body }) => ({ method, path: path.replace('/api/v2', ''), body }))

async function openCatalogue() {
  render(<App />)
  const user = await logIn()
  await screen.findByRole('heading', { level: 1, name: 'Board' })
  return user
}

/** Logs in and puts a blank card in the typewriter, with the Open drawer on view. */
async function openBlank() {
  const user = await openCatalogue()
  await user.click(drawer('Open'))
  await user.click(typeNew())
  return user
}

let board: number

beforeEach(() => {
  fake.clearProjects()
  fake.label('Garden')
  board = fake.addProject({
    title: 'Board',
    buckets: [{ title: 'Inbox', tasks: [LAMP] }, { title: 'Open', tasks: [{ title: SEAL, labels: ['Home'], description: '<p>Greying.</p>' }] }, { title: 'Done' }],
  }).id
  fake.addProject({ title: 'Garden shed', buckets: [{ title: 'Beds' }, { title: 'Done' }] })
})

describe('typing a new card', () => {
  test('an emoji typed at the start of the title is stored, but hidden on the card', async () => {
    const user = await openBlank()
    await user.type(title(), `🌱 ${NEW}`)
    await user.click(save())

    expect(await screen.findByText('Card #3 typed and filed in Inbox.')).toBeInTheDocument()
    expect(card()).toHaveTextContent(NEW)
    expect(screen.queryByText(/🌱/)).not.toBeInTheDocument()
    expect(fake.task(`🌱 ${NEW}`).title).toBe(`🌱 ${NEW}`)
  })

  test('files it into the default drawer of the cabinet on view and shows it there', async () => {
    const user = await openBlank()
    expect(card()).toHaveAccessibleName('Typing a new card')
    expect(title()).toHaveValue('')
    expect(title()).toHaveFocus()
    expect(description()).toHaveTextContent('')

    await user.type(title(), `  ${NEW} `)
    await user.click(description())
    await user.keyboard('With vinegar.')
    await user.click(save())

    expect(await screen.findByText('Card #3 typed and filed in Inbox.')).toBeInTheDocument()
    expect(card()).toHaveAccessibleName('Card #3')
    expect(card()).toHaveTextContent(NEW)
    expect(card()).toHaveTextContent('With vinegar.')
    expect(within(card()).getByRole('combobox', { name: 'Priority' })).toHaveDisplayValue('Unset')
    expect(drawer('Inbox')).toHaveTextContent('2 cards')
    expect(drawer('Inbox')).toHaveAttribute('aria-current', 'true')
    expect(screen.getByTestId('where')).toHaveTextContent('Inbox drawer · Card 2 of 2')
    expect(writes()).toEqual([{ method: 'POST', path: `/projects/${board}/tasks`, body: { title: NEW, description: '<p>With vinegar.</p>' } }])
    expect(fake.whereIs(NEW)).toEqual({ project: 'Board', bucket: 'Inbox', index: 3, done: false })
  })

  test('an empty title is refused before any call, and what was typed stays', async () => {
    const user = await openBlank()
    const calls = fake.requests.length
    await user.type(title(), '   ')
    await user.click(description())
    await user.keyboard('With vinegar.')
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card not typed: the title is empty.')
    expect(title()).toHaveFocus()
    expect(description()).toHaveTextContent('With vinegar.')
    expect(fake.requests).toHaveLength(calls)
  })

  test('Cancel drops it and shows the card that was on view; the next new card is blank again', async () => {
    const user = await openBlank()
    await user.type(title(), NEW)
    await user.click(within(card()).getByRole('button', { name: 'Cancel' }))

    expect(card()).toHaveAccessibleName('Card #2')
    expect(fake.writes).toEqual([])
    await user.click(typeNew())
    expect(title()).toHaveValue('')
  })

  test('works from an empty drawer, which has no card to file', async () => {
    const user = await openCatalogue()
    await user.click(screen.getByRole('button', { name: 'Garden shed' }))
    await screen.findByText('This drawer is empty.')
    expect(screen.queryByRole('button', { name: 'Retype title & description' })).not.toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'File this card' })).not.toBeInTheDocument()

    await user.click(typeNew())
    await user.type(title(), NEW)
    await user.click(save())

    expect(await screen.findByText('Card #1 typed and filed in Beds.')).toBeInTheDocument()
    expect(card()).toHaveAccessibleName('Card #1')
    expect(drawer('Beds')).toHaveTextContent('1 card')
    expect(fake.whereIs(NEW)).toMatchObject({ project: 'Garden shed', bucket: 'Beds' })
  })
})

describe('where Vikunja puts it', () => {
  test('a card Vikunja puts in another drawer is refiled to the default drawer', async () => {
    const user = await openBlank()
    // Vikunja puts new tasks in Open, though Inbox is the default drawer the catalogue knows.
    const view = fake.views.find((v) => v.project_id === board && v.view_kind === 'kanban')!
    const inbox = view.default_bucket_id
    view.default_bucket_id = fake.buckets.find((b) => b.title === 'Open')!.id
    await user.type(title(), NEW)
    await user.click(save())

    expect(await screen.findByText('Card #3 typed and filed in Inbox.')).toBeInTheDocument()
    expect(fake.whereIs(NEW).bucket).toBe('Inbox')
    expect(drawer('Inbox')).toHaveTextContent('2 cards')
    expect(drawer('Open')).toHaveTextContent('1 card')
    expect(writes()).toEqual([
      { method: 'POST', path: `/projects/${board}/tasks`, body: { title: NEW } },
      { method: 'PUT', path: `/projects/${board}/views/${view.id}/buckets/${inbox}/tasks`, body: { task_id: fake.task(NEW).id } },
    ])
  })
})

describe('a new card’s label', () => {
  const field = () => within(card()).getByRole('combobox', { name: 'Label' })
  const pick = async (user: Awaited<ReturnType<typeof openBlank>>, name: string) => user.click(await within(card()).findByRole('option', { name }))

  test('is put on after the card is filed, and gives the call number', async () => {
    const user = await openBlank()
    await user.type(title(), NEW)
    await user.click(field())
    await pick(user, 'Garden')
    await user.click(save())

    expect(await screen.findByText('Card #3 typed and filed in Inbox.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('GARDEN 3 D')
    expect(writes()).toEqual([
      { method: 'POST', path: `/projects/${board}/tasks`, body: { title: NEW } },
      { method: 'POST', path: `/tasks/${fake.task(NEW).id}/labels`, body: { label_id: fake.label('Garden').id } },
    ])
  })

  test('can be a new one', async () => {
    const user = await openBlank()
    await user.type(title(), NEW)
    await user.type(field(), 'Kitchen')
    await pick(user, 'New label: Kitchen')
    await user.click(save())

    expect(await screen.findByText('Card #3 typed and filed in Inbox.')).toBeInTheDocument()
    expect(fake.labelsOn(NEW)).toEqual(['Kitchen'])
  })

  test('typed but not picked, and no label has that name: nothing is saved', async () => {
    const user = await openBlank()
    await user.type(title(), NEW)
    await user.type(field(), 'Gardn')
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card not typed: there is no label “Gardn”; pick “New label: Gardn” to add it, or empty the field.')
    expect(title()).toHaveValue(NEW)
    expect(fake.writes).toEqual([])
  })
})

describe('when Vikunja refuses', () => {
  const NEW_TASK = /^\/projects\/\d+\/tasks$/
  const TASK_LABELS = /^\/tasks\/\d+\/labels$/
  const DRAWERS = /\/buckets\/tasks$/

  /** Types a new card with the label Garden, ready to save. */
  async function typeWithLabel() {
    const user = await openBlank()
    await user.type(title(), NEW)
    await user.type(within(card()).getByRole('combobox', { name: 'Label' }), 'Garden')
    return user
  }

  test('a card that isn’t created stays in the typewriter', async () => {
    fake.fail('POST', NEW_TASK, 403)
    const user = await openBlank()
    await user.type(title(), NEW)
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('Card not typed: you don’t have permission to change this cabinet.')
    expect(title()).toHaveValue(NEW)
    expect(drawer('Inbox')).toHaveTextContent('1 card')

    fake.stopFailing()
    await user.click(save())
    expect(await screen.findByText('Card #3 typed and filed in Inbox.')).toBeInTheDocument()
  })

  test('a new label created before the card was refused is named, and not created twice', async () => {
    fake.fail('POST', NEW_TASK, 'network')
    const user = await openBlank()
    await user.type(title(), NEW)
    await user.type(within(card()).getByRole('combobox', { name: 'Label' }), 'Kitchen')
    await user.click(await within(card()).findByRole('option', { name: 'New label: Kitchen' }))
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('New label “Kitchen” created, but card not typed: Vikunja can’t be reached.')
    expect(title()).toHaveValue(NEW)

    fake.stopFailing()
    await user.click(save())
    expect(await screen.findByText('Card #3 typed and filed in Inbox.')).toBeInTheDocument()
    expect(fake.labels.filter((l) => l.title === 'Kitchen')).toHaveLength(1)
  })

  test('label not put on: the card exists all the same, so it is shown and can’t be typed twice', async () => {
    fake.fail('POST', TASK_LABELS, 'network')
    const user = await typeWithLabel()
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card #3 typed and filed in Inbox, but “Garden” not put on: Vikunja can’t be reached.')
    expect(card()).toHaveAccessibleName('Card #3')
    expect(card()).toHaveTextContent('GEN 3 D')
    expect(fake.tasks.filter((t) => t.title === NEW)).toHaveLength(1)
  })

  test('not refiled to the default drawer: it is shown where Vikunja put it, with its label', async () => {
    fake.fail('PUT', /\/buckets\/\d+\/tasks$/, 412)
    const user = await typeWithLabel()
    fake.views.find((v) => v.project_id === board && v.view_kind === 'kanban')!.default_bucket_id = fake.buckets.find((b) => b.title === 'Open')!.id
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card #3 typed and filed in Open, but not refiled to Inbox: the drawer is full.')
    expect(card()).toHaveAccessibleName('Card #3')
    expect(card()).toHaveTextContent('GARDEN 3 D')
    expect(drawer('Open')).toHaveAttribute('aria-current', 'true')
  })

  test('the drawers can’t be read again: the slip says the card was typed, and its label is still put on', async () => {
    const user = await typeWithLabel()
    fake.fail('GET', DRAWERS, 'network')
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card #3 typed, but the drawers couldn’t be read again: Vikunja can’t be reached.')
    expect(card()).toHaveAccessibleName('Card #2')
    expect(fake.labelsOn(NEW)).toEqual(['Garden'])
  })

  test('neither refiling it nor putting its label on is allowed: the slip names both, and speaks of the card', async () => {
    fake.fail('PUT', /\/buckets\/\d+\/tasks$/, 403)
    fake.fail('POST', TASK_LABELS, 403)
    const user = await typeWithLabel()
    fake.views.find((v) => v.project_id === board && v.view_kind === 'kanban')!.default_bucket_id = fake.buckets.find((b) => b.title === 'Open')!.id
    await user.click(save())

    const reason = 'you don’t have permission to change this card'
    expect(await screen.findByRole('alert')).toHaveTextContent(`but not refiled to Inbox: ${reason}; “Garden” not put on: ${reason}.`)
    expect(fake.whereIs(NEW)).toMatchObject({ bucket: 'Open' })
    expect(fake.labelsOn(NEW)).toEqual([])
  })

  test('the drawers may not be read again: the slip speaks of opening the cabinet, not of changing it', async () => {
    const user = await typeWithLabel()
    fake.fail('GET', DRAWERS, 403)
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card #3 typed, but the drawers couldn’t be read again: you don’t have permission to open this cabinet.')
  })

  test('the labels may not be read: the slip speaks of them, and nothing is saved', async () => {
    const user = await typeWithLabel()
    fake.fail('GET', /^\/labels$/, 403)
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card not typed: you don’t have permission to read the labels.')
    expect(fake.writes).toEqual([])
  })

  test('the drawers can’t be read a second time: the card is shown as first read', async () => {
    const user = await typeWithLabel()
    fake.delay('POST', TASK_LABELS)
    await user.click(save())
    await waitFor(() => expect(fake.writes).toHaveLength(2))
    fake.fail('GET', DRAWERS, 'network')
    fake.release()

    expect(await screen.findByRole('alert')).toHaveTextContent('Card #3 typed and filed in Inbox, but the drawers couldn’t be read again: Vikunja can’t be reached.')
    expect(card()).toHaveAccessibleName('Card #3')
    expect(drawer('Inbox')).toHaveTextContent('2 cards')
  })

  test('the drawers can’t be read a second time after it was refiled: the first reading would show it in the wrong drawer, so the card on view stays', async () => {
    const user = await openBlank()
    await user.type(title(), NEW)
    fake.views.find((v) => v.project_id === board && v.view_kind === 'kanban')!.default_bucket_id = fake.buckets.find((b) => b.title === 'Open')!.id
    fake.delay('PUT', /\/buckets\/\d+\/tasks$/)
    await user.click(save())
    await waitFor(() => expect(fake.writes).toHaveLength(2))
    fake.fail('GET', DRAWERS, 'network')
    fake.release()

    expect(await screen.findByRole('alert')).toHaveTextContent('Card #3 typed, but the drawers couldn’t be read again: Vikunja can’t be reached.')
    expect(card()).toHaveAccessibleName('Card #2')
    expect(fake.whereIs(NEW)).toMatchObject({ bucket: 'Inbox' })
  })

  test('while Vikunja is saving it, nothing can be pressed', async () => {
    fake.delay('POST', NEW_TASK)
    const user = await openBlank()
    await user.type(title(), NEW)
    await user.click(save())
    expect(save()).toBeDisabled()
    expect(typeNew()).toBeDisabled()
    expect(drawer('Inbox')).toBeDisabled()
    fake.release()
    expect(await screen.findByText('Card #3 typed and filed in Inbox.')).toBeInTheDocument()
  })
})
