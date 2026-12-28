import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'

const SEAL = 'Replace the silicone seal around the bathtub.'
const BOARDS = 'Oil the wooden cutting boards.'
const CABLES = 'Sort the drawer of old cables.'

const card = () => screen.getByRole('article')
const labels = () => within(card()).getByRole('group', { name: 'Label' })
const field = () => within(labels()).getByRole('combobox', { name: 'Label' })
const suggestions = () => within(labels()).queryAllByRole('option').map((o) => o.textContent)
const takeOff = (name: string) => within(labels()).getByRole('button', { name: `Take the label “${name}” off` })
const save = () => within(card()).getByRole('button', { name: 'Save card' })
const cancel = () => within(card()).getByRole('button', { name: 'Cancel' })
const writes = () => fake.writes.map(({ method, path, body }) => ({ method, path: path.replace('/api/v2', ''), body }))

/** Logs in and puts the card with this title in the typewriter. */
async function openRetype(title: string) {
  render(<App />)
  const user = await logIn()
  await screen.findByRole('heading', { level: 1, name: 'Board' })
  const tab = screen.getByRole('button', { name: new RegExp(title.slice(0, 15)) })
  await user.click(tab)
  await user.click(screen.getByRole('button', { name: 'Retype title & description' }))
  return user
}

beforeEach(() => {
  fake.clearProjects()
  fake.label('Homelab')
  fake.label('Garden')
  fake.addProject({
    title: 'Board',
    buckets: [
      {
        title: 'Open',
        tasks: [{ title: SEAL, labels: ['Home'] }, { title: BOARDS }, { title: CABLES, labels: ['Home', 'Garden'] }],
      },
      { title: 'Done' },
    ],
  })
})

describe('taking the label off', () => {
  test('× and Save card take it off the card; it stays in Vikunja and on other cards', async () => {
    const { id } = fake.task(SEAL)
    const home = fake.label('Home').id
    const user = await openRetype(SEAL)
    expect(labels()).toHaveTextContent('Home')

    await user.click(takeOff('Home'))
    expect(field()).toHaveFocus()
    expect(fake.writes).toEqual([])
    await user.click(save())

    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(card()).toHaveAccessibleName('Card #1')
    expect(card()).toHaveTextContent('GEN 1 R')
    expect(card()).not.toHaveTextContent('HOME')
    expect(writes()).toEqual([{ method: 'DELETE', path: `/tasks/${id}/labels/${home}`, body: null }])
    expect(fake.labels.map((l) => l.title)).toContain('Home')
    expect(fake.labelsOn(CABLES)).toEqual(['Home', 'Garden'])
  })

  test('Cancel discards it', async () => {
    const user = await openRetype(SEAL)
    await user.click(takeOff('Home'))
    await user.click(cancel())

    expect(card()).toHaveTextContent('HOME 1 R')
    expect(fake.writes).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Retype title & description' }))
    expect(takeOff('Home')).toBeInTheDocument()
  })
})

describe('setting a label', () => {
  test('the field suggests the user’s labels; the one picked is put on the card on Save card', async () => {
    const { id } = fake.task(BOARDS)
    const user = await openRetype(BOARDS)
    await user.click(field())
    await within(labels()).findByRole('option', { name: 'Garden' })
    expect(suggestions()).toEqual(['Garden', 'Home', 'Homelab'])

    await user.type(field(), 'home')
    expect(suggestions()).toEqual(['Home', 'Homelab'])
    await user.click(within(labels()).getByRole('option', { name: 'Homelab' }))
    expect(fake.writes).toEqual([])
    await user.click(save())

    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('HMLB 2 O')
    expect(writes()).toEqual([{ method: 'POST', path: `/tasks/${id}/labels`, body: { label_id: fake.label('Homelab').id } }])
  })

  test('all labels are suggested, however many pages Vikunja sends', async () => {
    for (let i = 1; i <= 60; i++) fake.label(`Shelf ${i}`)
    const user = await openRetype(BOARDS)
    await user.type(field(), 'Shelf 60')
    expect(await within(labels()).findByRole('option', { name: 'Shelf 60' })).toBeInTheDocument()
  })

  test('the keyboard picks a suggestion; Escape closes the list', async () => {
    const user = await openRetype(BOARDS)
    await user.click(field())
    await within(labels()).findByRole('option', { name: 'Garden' })
    await user.keyboard('{Escape}')
    expect(suggestions()).toEqual([])
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(field()).toHaveAttribute('aria-activedescendant', within(labels()).getByRole('option', { name: 'Home' }).id)
    // A second Enter must not take the label straight off again.
    await user.keyboard('{Enter}{Enter}')
    expect(takeOff('Home')).toBeInTheDocument()
    await user.tab()
    expect(takeOff('Home')).toHaveFocus()
    expect(fake.writes).toEqual([])
  })

  test('“New label: …” creates the label, without a colour, on Save card', async () => {
    const { id } = fake.task(BOARDS)
    const user = await openRetype(BOARDS)
    await user.type(field(), 'Kitchen')
    await user.click(await within(labels()).findByRole('option', { name: 'New label: Kitchen' }))
    expect(fake.writes).toEqual([])
    await user.click(save())

    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('KTCHN 2 O')
    expect(writes()).toEqual([
      { method: 'POST', path: '/labels', body: { title: 'Kitchen' } },
      { method: 'POST', path: `/tasks/${id}/labels`, body: { label_id: fake.label('Kitchen').id } },
    ])
  })

  test('Cancel creates and changes nothing', async () => {
    const user = await openRetype(BOARDS)
    await user.type(field(), 'Kitchen')
    await user.click(await within(labels()).findByRole('option', { name: 'New label: Kitchen' }))
    await user.click(cancel())
    expect(card()).toHaveTextContent('GEN 2 O')
    expect(fake.writes).toEqual([])
  })

  test('a name typed in full but not picked counts if the label exists', async () => {
    const user = await openRetype(BOARDS)
    await user.type(field(), 'garden')
    await user.click(save())
    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(fake.labelsOn(BOARDS)).toEqual(['Garden'])
  })

  test('of two labels that differ only in case, the one typed exactly counts', async () => {
    fake.label('garden')
    const user = await openRetype(BOARDS)
    await user.type(field(), 'garden')
    await user.click(save())
    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(fake.labelsOn(BOARDS)).toEqual(['garden'])
  })

  test('a name typed but not picked never makes a new label', async () => {
    const user = await openRetype(BOARDS)
    await user.type(field(), 'Gardn')
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('Card not retyped: there is no label “Gardn”; pick “New label: Gardn” to add it, or empty the field.')
    expect(field()).toHaveValue('Gardn')
    expect(fake.writes).toEqual([])
  })

  test('a label replaces the one taken off, saved along with the title', async () => {
    const { id } = fake.task(SEAL)
    const user = await openRetype(SEAL)
    await user.type(within(card()).getByRole('textbox', { name: 'Title' }), ' Soon.')
    await user.click(takeOff('Home'))
    await user.click(await within(labels()).findByRole('option', { name: 'Garden' }))
    await user.click(save())

    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('GARDEN 1 R')
    expect(card()).toHaveTextContent(`${SEAL} Soon.`)
    expect(writes()).toEqual([
      { method: 'DELETE', path: `/tasks/${id}/labels/${fake.label('Home').id}`, body: null },
      { method: 'POST', path: `/tasks/${id}/labels`, body: { label_id: fake.label('Garden').id } },
      { method: 'PATCH', path: `/tasks/${id}`, body: { title: `${SEAL} Soon.` } },
    ])
  })
})

describe('a card with several labels', () => {
  test('shows them read-only with a note, and retyping leaves them alone', async () => {
    const user = await openRetype(CABLES)
    expect(labels()).toHaveTextContent('Home, Garden')
    expect(labels()).toHaveTextContent('This card has several labels; edit them in Vikunja.')
    expect(within(labels()).queryByRole('button')).not.toBeInTheDocument()
    expect(within(labels()).queryByRole('combobox')).not.toBeInTheDocument()

    await user.type(within(card()).getByRole('textbox', { name: 'Title' }), ' Soon.')
    await user.click(save())
    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(writes().map((w) => w.method)).toEqual(['PATCH'])
    expect(fake.labelsOn(`${CABLES} Soon.`)).toEqual(['Home', 'Garden'])
  })
})

describe('when Vikunja refuses', () => {
  const TASK_LABELS = /^\/tasks\/\d+\/labels$/
  const pickGarden = async (user: Awaited<ReturnType<typeof openRetype>>) => user.click(await within(labels()).findByRole('option', { name: 'Garden' }))

  test('a label that can’t be taken off stays, and so does what was typed', async () => {
    fake.fail('DELETE', /^\/tasks\/\d+\/labels\/\d+$/, 403)
    const user = await openRetype(SEAL)
    await user.click(takeOff('Home'))
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('Card not retyped: you don’t have permission to change this card.')
    expect(field()).toHaveValue('')
    await user.click(cancel())
    expect(card()).toHaveTextContent('HOME 1 R')
  })

  test.each([
    ['GET', 'read the labels'],
    ['POST', 'add a label'],
  ])('a new label that %s /labels refuses: the slip says what isn’t allowed, and nothing is changed', async (method, attempt) => {
    const user = await openRetype(BOARDS)
    await user.type(field(), 'Kitchen')
    await user.click(await within(labels()).findByRole('option', { name: 'New label: Kitchen' }))
    fake.fail(method, /^\/labels$/, 403)
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent(`Card not retyped: you don’t have permission to ${attempt}.`)
    expect(fake.labels.some((l) => l.title === 'Kitchen')).toBe(false)
    expect(fake.labelsOn(BOARDS)).toEqual([])
  })

  test('taken off but the other not put on: the slip says so, and saving again does the rest', async () => {
    fake.fail('POST', TASK_LABELS, 'network')
    const user = await openRetype(SEAL)
    await user.click(takeOff('Home'))
    await pickGarden(user)
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('“Home” taken off, but “Garden” not put on: Vikunja can’t be reached.')
    expect(takeOff('Garden')).toBeEnabled()

    fake.stopFailing()
    await user.click(save())
    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('GARDEN 1 R')
    expect(writes().map((w) => w.method)).toEqual(['DELETE', 'POST', 'POST'])
  })

  describe('saving again after a label wasn’t put on', () => {
    const title = () => within(card()).getByRole('textbox', { name: 'Title' })
    const description = () => within(card()).getByRole('textbox', { name: 'Description' })
    const CHANGED = 'Card not retyped: the card was changed in Vikunja meanwhile'

    /** Changes the label from Home to Garden, with what `type` types besides; Garden isn't put on. */
    async function saveHalf(whileOpen: () => void = () => {}, type: (user: Awaited<ReturnType<typeof openRetype>>) => Promise<void> = async () => {}) {
      fake.fail('POST', TASK_LABELS, 'network')
      const user = await openRetype(SEAL)
      whileOpen()
      await type(user)
      await user.click(takeOff('Home'))
      await pickGarden(user)
      await user.click(save())
      expect(await screen.findByRole('alert')).toHaveTextContent('“Garden” not put on')
      fake.stopFailing()
      return user
    }

    test('a title changed in Vikunja stays when only the label was retyped', async () => {
      const task = fake.task(SEAL)
      const user = await saveHalf(() => { task.title = 'Changed in Vikunja.' })
      await user.click(save())

      expect(await screen.findByText('Retyped.')).toBeInTheDocument()
      expect(card()).toHaveTextContent('Changed in Vikunja.')
      expect(task.title).toBe('Changed in Vikunja.')
      expect(fake.labelsOn('Changed in Vikunja.')).toEqual(['Garden'])
      expect(writes().map((w) => w.method)).toEqual(['DELETE', 'POST', 'POST'])
    })

    test('a title typed only now is refused when it was changed in Vikunja', async () => {
      const task = fake.task(SEAL)
      const user = await saveHalf(() => { task.title = 'Changed in Vikunja.' })
      const sent = fake.writes.length
      await user.clear(title())
      await user.type(title(), 'Reseal the bathtub.')
      await user.click(save())

      expect(await screen.findByText(new RegExp(CHANGED))).toBeInTheDocument()
      expect(task.title).toBe('Changed in Vikunja.')
      expect(fake.writes).toHaveLength(sent)
      expect(title()).toHaveValue('Reseal the bathtub.')
    })

    test('a description typed only now is refused when it was changed in Vikunja', async () => {
      const task = fake.task(SEAL)
      const user = await saveHalf(() => { task.description = '<p>Changed in Vikunja.</p>' })
      const sent = fake.writes.length
      await user.click(description())
      await user.keyboard('Use white silicone.')
      await user.click(save())

      expect(await screen.findByText(new RegExp(CHANGED))).toBeInTheDocument()
      expect(task.description).toBe('<p>Changed in Vikunja.</p>')
      expect(fake.writes).toHaveLength(sent)
      expect(description()).toHaveTextContent('Use white silicone.')
    })

    test('a retyped title is sent with its hidden emoji when nothing was changed in Vikunja', async () => {
      const task = fake.task(SEAL)
      task.title = `🏠 ${SEAL}`
      const user = await saveHalf(undefined, async (user) => {
        await user.clear(title())
        await user.type(title(), 'Reseal the bathtub.')
      })
      expect(task.title).toBe(`🏠 ${SEAL}`)
      await user.click(save())

      expect(await screen.findByText('Retyped.')).toBeInTheDocument()
      expect(task.title).toBe('🏠 Reseal the bathtub.')
      expect(fake.labelsOn(task.title)).toEqual(['Garden'])
    })

    test('a typed description is refused when it was changed in Vikunja during the first save', async () => {
      const task = fake.task(BOARDS)
      fake.fail('PATCH', /^\/tasks\/\d+$/, 'network')
      const user = await openRetype(BOARDS)
      await user.click(description())
      await user.keyboard('Twice a year.')
      await user.click(field())
      await pickGarden(user)
      fake.delay('POST', TASK_LABELS)
      await user.click(save())
      await vi.waitFor(() => expect(fake.writes).toHaveLength(1))
      task.description = '<p>Changed in Vikunja.</p>'
      fake.release()
      expect(await screen.findByRole('alert')).toHaveTextContent('“Garden” put on, but description not retyped')

      fake.stopFailing()
      await user.click(save())
      expect(await screen.findByText(new RegExp(CHANGED))).toBeInTheDocument()
      expect(task.description).toBe('<p>Changed in Vikunja.</p>')
      expect(description()).toHaveTextContent('Twice a year.')
    })

    test('a title that Vikunja took although its reply was lost counts as retyped', async () => {
      const task = fake.task(BOARDS)
      fake.fail('PATCH', /^\/tasks\/\d+$/, 'network')
      const user = await openRetype(BOARDS)
      await user.clear(title())
      await user.type(title(), 'Wax the boards.')
      await user.click(field())
      await pickGarden(user)
      // The fake refuses the PATCH without taking it, so the title is set here in its place.
      fake.delay('POST', TASK_LABELS)
      await user.click(save())
      await vi.waitFor(() => expect(fake.writes).toHaveLength(1))
      task.title = 'Wax the boards.'
      fake.release()

      expect(await screen.findByText('Retyped.')).toBeInTheDocument()
      expect(card()).toHaveAccessibleName('Card #2')
      expect(card()).toHaveTextContent('Wax the boards.')
    })

    test('a retyped title that Vikunja already holds is not refused', async () => {
      const task = fake.task(SEAL)
      const user = await saveHalf(undefined, async (user) => {
        await user.clear(title())
        await user.type(title(), 'Reseal the bathtub.')
      })
      task.title = 'Reseal the bathtub.'
      await user.click(save())

      expect(await screen.findByText('Retyped.')).toBeInTheDocument()
      expect(fake.labelsOn('Reseal the bathtub.')).toEqual(['Garden'])
    })
  })

  test('the slip names everything that wasn’t saved', async () => {
    fake.fail('POST', TASK_LABELS, 'network')
    const user = await openRetype(SEAL)
    await user.type(within(card()).getByRole('textbox', { name: 'Title' }), ' Soon.')
    await user.click(takeOff('Home'))
    await pickGarden(user)
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('“Home” taken off, but “Garden” not put on, title not retyped: Vikunja can’t be reached.')
  })

  test('a new label that was created but not put on isn’t created twice', async () => {
    fake.fail('POST', TASK_LABELS, 'network')
    const user = await openRetype(BOARDS)
    await user.type(field(), 'Kitchen')
    await user.click(await within(labels()).findByRole('option', { name: 'New label: Kitchen' }))
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('New label “Kitchen” created, but “Kitchen” not put on: Vikunja can’t be reached.')

    fake.stopFailing()
    await user.click(save())
    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(fake.labels.filter((l) => l.title === 'Kitchen')).toHaveLength(1)
    expect(fake.labelsOn(BOARDS)).toEqual(['Kitchen'])
  })

  test('label changed but title refused: the slip says so, and Cancel shows the card as Vikunja has it', async () => {
    fake.fail('PATCH', /^\/tasks\/\d+$/, 'network')
    const user = await openRetype(BOARDS)
    await user.type(within(card()).getByRole('textbox', { name: 'Title' }), ' Soon.')
    await user.click(field())
    await pickGarden(user)
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('“Garden” put on, but title not retyped: Vikunja can’t be reached.')
    await user.click(cancel())
    expect(card()).toHaveTextContent('GARDEN 2 O')
    expect(card()).not.toHaveTextContent('Soon.')
  })

  test('a label saved but the card not read again still counts as saved', async () => {
    const user = await openRetype(BOARDS)
    await user.click(field())
    await pickGarden(user)
    fake.delay('POST', TASK_LABELS)
    await user.click(save())
    expect(save()).toBeDisabled()
    await vi.waitFor(() => expect(fake.writes).toHaveLength(1))
    fake.fail('GET', /^\/tasks\/\d+$/, 'network')
    fake.release()
    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('GARDEN 2 O')
  })

  test('a label set in Vikunja meanwhile is left alone', async () => {
    const user = await openRetype(BOARDS)
    fake.task(BOARDS).labelIds.push(fake.label('Homelab').id)
    await user.click(field())
    await pickGarden(user)
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('Card not retyped: the card was changed in Vikunja meanwhile')
    expect(fake.writes).toEqual([])
  })

  test('labels that can’t be read are asked for again on the next click', async () => {
    fake.fail('GET', /^\/labels$/, 'network')
    const user = await openRetype(BOARDS)
    await user.click(field())
    expect(await within(labels()).findByRole('status')).toHaveTextContent('Your labels couldn’t be read from Vikunja')
    fake.stopFailing()
    await user.click(field())
    expect(await within(labels()).findByRole('option', { name: 'Garden' })).toBeInTheDocument()
    expect(within(labels()).queryByRole('status')).not.toBeInTheDocument()
  })
})
