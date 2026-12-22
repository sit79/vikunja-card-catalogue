import { render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'
import { selectText } from './test/typing'

const LAMP = 'Replace the balcony lamp.'
const NOTE = '<p>measure the <strong>socket</strong></p>'

const card = () => screen.getByRole('article')
const pencilNotes = () => within(screen.getByRole('list', { name: 'Pencil notes' })).getAllByRole('listitem')
const pencilNoteWith = (text: string) => pencilNotes().find((li) => li.textContent?.includes(text))!
const edit = (text = 'measure') => within(pencilNoteWith(text)).getByRole('button', { name: 'Edit' })
const editor = () => within(card()).getByRole('textbox', { name: 'Pencil note' })
const key = (name: string) => within(within(card()).getByRole('toolbar', { name: 'Formatting' })).getByRole('button', { name })
const save = () => within(card()).getByRole('button', { name: 'Save pencil note' })
const cancel = () => within(card()).getByRole('button', { name: 'Cancel' })
const stored = () => fake.task(LAMP).comments[0].comment

/** Logs in and turns over the lamp's card, whose pencil notes are read. */
async function atTheLampsBack() {
  render(<App />)
  const user = await logIn()
  await user.click(await screen.findByRole('button', { name: 'Turn over' }))
  await screen.findByRole('list', { name: 'Pencil notes' })
  return user
}

/** Opens the user's own pencil note and makes "measure the" italic. */
async function changeTheNote() {
  const user = await atTheLampsBack()
  await user.click(edit())
  selectText(editor(), 'measure the')
  await user.click(key('Italic'))
  return user
}
const CHANGED = '<p><em>measure the</em> <strong>socket</strong></p>'

beforeEach(() => {
  fake.addUser({ username: 'bot-claude', password: 'beep boop' })
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      {
        title: 'Inbox',
        tasks: [
          {
            title: LAMP,
            comments: [
              { comment: NOTE, created: '2026-05-01T12:00:00Z' },
              { comment: '<p>E27 is in stock</p>', created: '2026-04-01T12:00:00Z', author: 'bot-claude' },
            ],
          },
          'Oil the cutting boards.',
        ],
      },
      { title: 'Done' },
    ],
  })
})

describe('editing a pencil note', () => {
  test('Save pencil note saves it as HTML; the back and the front show it, and a slip says so', async () => {
    const { id, comments } = fake.task(LAMP)
    const user = await atTheLampsBack()

    await user.click(edit())
    expect(card()).toHaveAccessibleName('Editing a pencil note on card #1')
    expect(editor()).toHaveTextContent('measure the socket')
    selectText(editor(), 'measure the ')
    await user.click(key('Italic'))
    await user.click(save())

    expect(await screen.findByText('Pencil note edited.')).toBeInTheDocument()
    expect(fake.writes).toEqual([
      {
        method: 'PATCH',
        path: `/api/v2/tasks/${id}/comments/${comments[0].id}`,
        contentType: 'application/merge-patch+json',
        body: { comment: '<p><em>measure the </em><strong>socket</strong></p>' },
      },
    ])
    expect(card()).toHaveAccessibleName('Card #1, back')
    await waitFor(() => expect(pencilNoteWith('measure').querySelector('em')).toHaveTextContent('measure the'))
    expect(pencilNotes()).toHaveLength(2)
  })

  test('Edit is only on the user’s own pencil notes; those by others have Reply', async () => {
    await atTheLampsBack()
    expect(edit()).toBeInTheDocument()
    expect(within(pencilNoteWith('measure')).queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument()
    expect(within(pencilNoteWith('E27')).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
  })

  test('the editor has the focus, so typing can start at once', async () => {
    const user = await atTheLampsBack()
    await user.click(edit())
    await waitFor(() => expect(editor()).toHaveFocus())
  })

  test('the newest pencil note shows its new text on the front', async () => {
    const user = await atTheLampsBack()
    await user.click(edit())
    selectText(editor(), 'measure')
    await user.keyboard('check')
    await user.click(save())
    await screen.findByText('Pencil note edited.')
    await user.click(screen.getByRole('button', { name: 'Front' }))
    expect(screen.getByTestId('pencil-note')).toHaveTextContent('check the socket')
  })

  test('saving it unchanged sends nothing and shows no slip', async () => {
    const user = await atTheLampsBack()
    await user.click(edit())
    await user.click(save())
    await waitFor(() => expect(card()).toHaveAccessibleName('Card #1, back'))
    expect(fake.writes).toEqual([])
    expect(screen.queryByText('Pencil note edited.')).not.toBeInTheDocument()
  })

  test('a crossed-out pencil note is edited without its line and stays crossed out', async () => {
    fake.task(LAMP).comments[0].comment = `<s>${NOTE}</s>`
    const user = await atTheLampsBack()
    await user.click(edit())
    expect(editor().querySelector('s')).toBeNull()
    selectText(editor(), 'measure the')
    await user.click(key('Italic'))
    await user.click(save())

    await screen.findByText('Pencil note edited.')
    expect(stored()).toBe(`<s>${CHANGED}</s>`)
    expect(await within(pencilNoteWith('measure')).findByRole('button', { name: 'Uncross' })).toBeInTheDocument()
  })

  test('an emptied pencil note is refused before any call, and the editor stays', async () => {
    fake.task(LAMP).comments[0].comment = '<p>socket</p>'
    const user = await atTheLampsBack()
    await user.click(edit('socket'))
    selectText(editor(), 'socket')
    await user.keyboard('{Backspace}')
    const calls = fake.requests.length
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Pencil note not edited: it is empty; cross it out to take it back.')
    expect(editor()).toBeInTheDocument()
    expect(fake.requests).toHaveLength(calls)
  })

  test('afterwards the back is at the same continuation card', async () => {
    fake.task(LAMP).comments = Array.from({ length: 20 }, (_, i) => ({
      ...fake.task(LAMP).comments[0], id: 9000 + i, comment: `<p>remark ${i + 1}.</p>`, created: `2026-04-${String(i + 1).padStart(2, '0')}T12:00:00Z`,
    }))
    const user = await atTheLampsBack()
    await user.click(screen.getByRole('button', { name: 'Next continuation card' }))
    const where = screen.getByText(/^Card 2 of/).textContent!
    await user.click(within(pencilNotes()[0]).getByRole('button', { name: 'Edit' }))
    await user.click(cancel())
    expect(screen.getByText(where)).toBeInTheDocument()
  })

  test('shortened so that it needs no continuation card, it is on the back itself', async () => {
    const own = fake.task(LAMP).comments[0]
    fake.task(LAMP).comments = [
      { ...own, id: 9001, comment: `<p>${'newer words '.repeat(30)}</p>`, created: '2026-04-02T12:00:00Z' },
      { ...own, id: 9002, comment: `<p>${'older words '.repeat(30)}</p>`, created: '2026-04-01T12:00:00Z' },
    ]
    const user = await atTheLampsBack()
    await user.click(screen.getByRole('button', { name: 'Next continuation card' }))
    await user.click(edit('older'))
    selectText(editor(), 'older words '.repeat(30).trim())
    await user.keyboard('short')
    await user.click(save())

    await waitFor(() => expect(pencilNotes()).toHaveLength(2))
    expect(screen.getByRole('list', { name: 'Date stamps' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Add a pencil note' })).toBeInTheDocument()
  })

  test('it can be edited again only once the back has read its new text', async () => {
    const user = await changeTheNote()
    fake.delay('GET', /\/comments$/)
    await user.click(save())
    await screen.findByText('Pencil note edited.')
    expect(edit()).toBeDisabled()

    fake.release()
    await waitFor(() => expect(edit()).toBeEnabled())
    await user.click(edit())
    expect(editor().querySelector('em')).toHaveTextContent('measure the')
  })
})

describe('Cancel', () => {
  test('discards the changes', async () => {
    const user = await changeTheNote()
    await user.click(cancel())

    expect(card()).toHaveAccessibleName('Card #1, back')
    expect(fake.writes).toEqual([])
    await user.click(edit())
    expect(editor().querySelector('em')).toBeNull()
  })
})

describe('while a pencil note is in the typewriter', () => {
  test('nothing can take the card away until it is saved or cancelled', async () => {
    fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds' }] })
    const user = await atTheLampsBack()
    await user.click(edit())
    const away = () => [
      screen.getByRole('button', { name: /Oil the cutting/ }),
      screen.getByRole('button', { name: /^Done.*cards$/ }),
      screen.getByRole('button', { name: 'Garden' }),
      screen.getByRole('button', { name: 'Beds' }),
      screen.getByRole('button', { name: 'Retype title & description' }),
    ]
    away().forEach((b) => expect(b).toBeDisabled())
    for (const name of ['Next card', 'Previous card', 'Front']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    await user.click(cancel())
    away().forEach((b) => expect(b).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Front' })).toBeInTheDocument()
  })

  test('its controls wait while Vikunja saves', async () => {
    fake.delay('PATCH', /\/comments\/\d+$/)
    const user = await changeTheNote()
    await user.click(save())
    expect(save()).toBeDisabled()
    expect(cancel()).toBeDisabled()
    expect(editor()).toHaveAttribute('contenteditable', 'false')
    fake.release()
    expect(await screen.findByText('Pencil note edited.')).toBeInTheDocument()
  })
})

describe('when Vikunja refuses', () => {
  test.each([
    ['without permission', 403, 'you don’t have permission to change this pencil note'],
    ['when the network is down', 'network', 'Vikunja can’t be reached'],
  ] as const)('%s an error slip shows and what was typed stays', async (_, how, reason) => {
    fake.fail('PATCH', /\/comments\/\d+$/, how)
    const user = await changeTheNote()
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent(`Pencil note not edited: ${reason}.`)
    expect(editor().querySelector('em')).toHaveTextContent('measure the')
    expect(stored()).toBe(NOTE)

    fake.stopFailing()
    await user.click(save())
    expect(await screen.findByText('Pencil note edited.')).toBeInTheDocument()
    expect(stored()).toBe(CHANGED)
  })

  test('a pencil note changed elsewhere since the back was turned is not overwritten', async () => {
    const user = await changeTheNote()
    fake.task(LAMP).comments[0].comment = '<p>Changed in Vikunja.</p>'
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Pencil note not edited: the pencil note was changed in Vikunja meanwhile; copy your text and reload the page.')
    expect(stored()).toBe('<p>Changed in Vikunja.</p>')
    expect(fake.writes).toEqual([])
    expect(editor().querySelector('em')).toHaveTextContent('measure the')
  })
})
