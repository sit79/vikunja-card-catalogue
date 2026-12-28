import { render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { formatStampDate } from './catalogue/mapping'
import { fake } from './test/fakeVikunja'
import { logIn as logInAsAda } from './test/logIn'

const LAMP = 'Replace the balcony lamp.'
const BOARDS = 'Oil the cutting boards.'

async function logIn() {
  const user = await logInAsAda()
  await screen.findByRole('heading', { level: 1 })
  return user
}

const card = () => screen.getByRole('article')
/** A tab shows only the start of a title. */
const tabOf = (title: string) => within(screen.getByRole('navigation', { name: 'Cards in this drawer' })).getByRole('button', { name: new RegExp(title.slice(0, 8)) })
const field = () => within(card()).getByRole('textbox', { name: 'Add a pencil note' })
const add = () => within(card()).getByRole('button', { name: 'Add' })
const pencilNotes = () => within(screen.getByRole('list', { name: 'Pencil notes' })).getAllByRole('listitem')
/** Waits until the back, which reads its pencil notes again after a save, shows this many. */
const showsPencilNotes = (n: number) => waitFor(() => expect(pencilNotes()).toHaveLength(n))
const pencilNoteWith = (text: string) => pencilNotes().find((li) => li.textContent?.includes(text))!
const stored = (title: string) => fake.task(title).comments.map((c) => c.comment)
const today = () => formatStampDate(new Date().toISOString())

/** Logs in and turns over the lamp's card, whose pencil notes are read. */
async function atTheLampsBack() {
  render(<App />)
  const user = await logIn()
  await user.click(screen.getByRole('button', { name: 'Turn' }))
  await screen.findByRole('list', { name: 'Pencil notes' })
  return user
}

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
            created: '2026-03-14T12:00:00Z',
            comments: [
              { comment: '<p>measure the <strong>socket</strong></p>', created: '2026-04-01T12:00:00Z' },
              { comment: '<p>E27 is in stock</p>', created: '2026-05-01T12:00:00Z', author: 'bot-claude' },
            ],
          },
          { title: BOARDS },
          { title: 'Read every note.', comments: Array.from({ length: 20 }, (_, i) => ({ comment: `<p>note ${i + 1}</p>`, created: `2026-04-${String(i + 1).padStart(2, '0')}T12:00:00Z`, author: 'bot-claude' })) },
        ],
      },
    ],
  })
})

describe('adding a pencil note', () => {
  test('Add posts it as HTML; it appears first on the back, and a slip shows', async () => {
    const user = await atTheLampsBack()

    await user.type(field(), 'ask <Bob> & Eve first')
    await user.click(add())

    expect(await screen.findByRole('status')).toHaveTextContent('Pencil note added to card #1.')
    await showsPencilNotes(3)
    expect(pencilNotes()[0]).toHaveTextContent(`ask <Bob> & Eve firstada, ${today()}`)
    expect(field()).toHaveValue('')
    expect(fake.writes).toEqual([
      { method: 'POST', path: expect.stringMatching(/\/tasks\/\d+\/comments$/), contentType: 'application/json', body: { comment: '<p>ask &lt;Bob&gt; &amp; Eve first</p>' } },
    ])
  })

  test('the first pencil note on a card brings the pencil asterisk to its front and its tab', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(tabOf(BOARDS))
    expect(within(card()).queryByRole('img', { name: 'Has pencil notes' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Turn' }))
    await user.type(field(), 'use linseed oil{Enter}')
    await screen.findByText(/^Pencil note added/)
    await user.click(screen.getByRole('button', { name: 'Front' }))

    expect(within(card()).getByRole('img', { name: 'Has pencil notes' })).toBeInTheDocument()
    expect(within(tabOf(BOARDS)).getByRole('img', { name: 'Has pencil notes' })).toBeInTheDocument()
    expect(stored(BOARDS)).toEqual(['<p>use linseed oil</p>'])
  })

  test('the date stamps are Vikunja’s after the pencil note', async () => {
    const user = await atTheLampsBack()
    await user.type(field(), 'ask Bob{Enter}')
    await screen.findByRole('status')

    expect(within(card()).getByRole('list', { name: 'Date stamps' })).toHaveTextContent(`Last changed${today()}`)
  })

  test('the first pencil note on a card replaces “no notes yet”', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(screen.getByRole('button', { name: 'Next card' }))
    await user.click(screen.getByRole('button', { name: 'Turn' }))
    await screen.findByText('no notes yet')

    await user.type(field(), 'linseed oil{Enter}')

    await screen.findByRole('list', { name: 'Pencil notes' })
    await showsPencilNotes(1)
    expect(screen.queryByText('no notes yet')).not.toBeInTheDocument()
  })

  test('nothing is sent when nothing is typed', async () => {
    const user = await atTheLampsBack()
    await user.type(field(), '   {Enter}')
    await user.click(add())
    expect(fake.writes).toEqual([])
  })

  test('while it is on its way nothing changes and Add waits', async () => {
    fake.delay('POST', /\/comments$/)
    const user = await atTheLampsBack()
    await user.type(field(), 'ask Bob{Enter}')

    expect(add()).toBeDisabled()
    expect(field()).toHaveValue('ask Bob')
    expect(pencilNotes()).toHaveLength(2)

    fake.release()
    await screen.findByRole('status')
    await showsPencilNotes(3)
    expect(add()).toBeEnabled()
  })

  test.each([
    ['without permission', 403, 'you don’t have permission to change this card'],
    ['when the network is down', 'network', 'Vikunja can’t be reached'],
  ] as const)('%s an error slip shows, and the typed text stays', async (_, how, reason) => {
    fake.fail('POST', /\/comments$/, how)
    const user = await atTheLampsBack()
    await user.type(field(), 'ask Bob{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent(`Pencil note not added: ${reason}.`)
    expect(field()).toHaveValue('ask Bob')
    expect(pencilNotes()).toHaveLength(2)
    expect(stored(LAMP)).toHaveLength(2)
  })

  test('it still counts as added when the card can’t be read again', async () => {
    fake.fail('GET', /^\/tasks\/\d+$/, 500)
    const user = await atTheLampsBack()
    await user.type(field(), 'ask Bob{Enter}')

    expect(await screen.findByRole('status')).toHaveTextContent('Pencil note added to card #1.')
    await showsPencilNotes(3)
  })

  test('when the session ends before the card is read again, the login card comes', async () => {
    fake.delay('GET', /^\/tasks\/\d+$/)
    const user = await atTheLampsBack()
    await user.type(field(), 'ask Bob{Enter}')
    await waitFor(() => expect(stored(LAMP)).toHaveLength(3))
    // On the front, no pencil notes are read, which would notice the end of the session as well.
    await user.click(screen.getByRole('button', { name: 'Front' }))
    fake.expireAccessTokens()
    fake.expireSession()
    fake.release()

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  test('typed text survives turning the card', async () => {
    const user = await atTheLampsBack()
    await user.type(field(), 'ask Bob')
    await user.click(screen.getByRole('button', { name: 'Front' }))
    await user.click(screen.getByRole('button', { name: 'Turn' }))
    expect(field()).toHaveValue('ask Bob')
  })

  test('added while the card is turned over and back, it appears on the back', async () => {
    fake.delay('POST', /\/comments$/)
    const user = await atTheLampsBack()
    await user.type(field(), 'ask Bob{Enter}')
    await user.click(screen.getByRole('button', { name: 'Front' }))
    await user.click(screen.getByRole('button', { name: 'Turn' }))
    await screen.findByRole('list', { name: 'Pencil notes' })
    fake.release()

    await showsPencilNotes(3)
    expect(field()).toHaveValue('')
  })

  test('the field is only on the back itself, not on its continuation cards', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(screen.getByRole('button', { name: 'Previous card' }))
    await user.click(screen.getByRole('button', { name: 'Turn' }))
    await user.click(await screen.findByRole('button', { name: 'Next continuation card' }))
    expect(within(card()).queryByRole('textbox')).not.toBeInTheDocument()
  })
})

describe('replying to a pencil note', () => {
  test('Reply is only on pencil notes by others', async () => {
    await atTheLampsBack()
    expect(within(pencilNoteWith('E27')).getByRole('button', { name: 'Reply' })).toBeInTheDocument()
    expect(within(pencilNoteWith('measure')).queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument()
  })

  test('a reply is a new pencil note that starts with a short quote of the one it answers', async () => {
    const user = await atTheLampsBack()

    await user.click(within(pencilNoteWith('E27')).getByRole('button', { name: 'Reply' }))
    const reply = within(card()).getByRole('textbox', { name: 'Reply to bot-claude' })
    expect(reply).toHaveFocus()
    await user.type(reply, 'then buy two{Enter}')

    await screen.findByRole('status')
    expect(stored(LAMP).at(-1)).toBe('<blockquote><p>E27 is in stock</p></blockquote><p>then buy two</p>')
    await showsPencilNotes(3)
    expect(within(pencilNotes()[0]).getByText('E27 is in stock').closest('blockquote')).not.toBeNull()
    expect(field()).toHaveValue('')
  })

  test('a reply can be called off; the typed text stays as a pencil note of its own', async () => {
    const user = await atTheLampsBack()
    await user.click(within(pencilNoteWith('E27')).getByRole('button', { name: 'Reply' }))
    await user.keyboard('buy two')
    await user.click(within(card()).getByRole('button', { name: 'Cancel reply' }))

    expect(field()).toHaveValue('buy two')
    await user.click(add())
    await screen.findByRole('status')
    expect(stored(LAMP).at(-1)).toBe('<p>buy two</p>')
  })

  test('Reply on a continuation card goes to the back, where the field is', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(screen.getByRole('button', { name: 'Previous card' }))
    await user.click(screen.getByRole('button', { name: 'Turn' }))
    await user.click(await screen.findByRole('button', { name: 'Next continuation card' }))
    await user.click(within(pencilNotes()[0]).getByRole('button', { name: 'Reply' }))

    expect(within(card()).getByRole('textbox', { name: 'Reply to bot-claude' })).toHaveFocus()
  })
})

describe('crossing out a pencil note', () => {
  const button = (name: string) => within(pencilNoteWith('measure')).getByRole('button', { name })

  test('Cross out strikes the whole pencil note through in place, Uncross removes the line; both are saved', async () => {
    const user = await atTheLampsBack()
    const [other, original] = [stored(LAMP)[1], '<p>measure the <strong>socket</strong></p>']

    await user.click(button('Cross out'))
    expect(await screen.findByText('Pencil note crossed out.')).toBeInTheDocument()
    expect(stored(LAMP)).toEqual([`<s>${original}</s>`, other])
    expect(pencilNotes()).toHaveLength(2)
    expect(pencilNotes()[1]).toBe(pencilNoteWith('measure'))
    await within(pencilNoteWith('measure')).findByRole('button', { name: 'Uncross' })
    expect(within(pencilNoteWith('measure')).getByText('socket').closest('s')).not.toBeNull()

    await user.click(button('Uncross'))
    expect(await screen.findByText('Pencil note uncrossed.')).toBeInTheDocument()
    expect(stored(LAMP)).toEqual([original, other])
    await within(pencilNoteWith('measure')).findByRole('button', { name: 'Cross out' })
    expect(within(pencilNoteWith('measure')).getByText('socket').closest('s')).toBeNull()
    expect(fake.writes.map((w) => w.method)).toEqual(['PATCH', 'PATCH'])
  })

  test('Cross out keeps an edit made in Vikunja since the back was turned', async () => {
    const user = await atTheLampsBack()
    fake.task(LAMP).comments[0].comment = '<p>measure the socket twice</p>'

    await user.click(button('Cross out'))
    await screen.findByText('Pencil note crossed out.')

    expect(stored(LAMP)[0]).toBe('<s><p>measure the socket twice</p></s>')
    await waitFor(() => expect(pencilNoteWith('measure')).toHaveTextContent('socket twice'))
  })

  test('a pencil note that is gone from Vikunja is named in the error slip', async () => {
    const user = await atTheLampsBack()
    fake.task(LAMP).comments.shift()
    await user.click(button('Cross out'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Pencil note not crossed out: Vikunja no longer has this pencil note.')
  })

  test('crossed out while the card is turned over and back, it shows struck through', async () => {
    fake.delay('PATCH', /\/comments\/\d+$/)
    const user = await atTheLampsBack()
    await user.click(button('Cross out'))
    await user.click(screen.getByRole('button', { name: 'Front' }))
    await user.click(screen.getByRole('button', { name: 'Turn' }))
    await screen.findByRole('list', { name: 'Pencil notes' })
    fake.release()

    expect(await within(card()).findByRole('button', { name: 'Uncross' })).toBeInTheDocument()
  })

  test('only the user’s own pencil notes can be crossed out: Vikunja lets nobody else change them', async () => {
    await atTheLampsBack()
    expect(within(pencilNoteWith('E27')).queryByRole('button', { name: 'Cross out' })).not.toBeInTheDocument()
  })

  test('a card whose only pencil note is crossed out keeps its pencil asterisk', async () => {
    render(<App />)
    const user = await logIn()
    await user.click(tabOf(BOARDS))
    await user.click(screen.getByRole('button', { name: 'Turn' }))
    await user.type(field(), 'use linseed oil{Enter}')
    await user.click(await within(card()).findByRole('button', { name: 'Cross out' }))
    await screen.findByText('Pencil note crossed out.')
    await user.click(screen.getByRole('button', { name: 'Front' }))

    expect(within(card()).getByRole('img', { name: 'Has pencil notes' })).toBeInTheDocument()
    expect(stored(BOARDS)).toEqual(['<s><p>use linseed oil</p></s>'])
  })

  test.each([
    ['without permission', 403, 'you don’t have permission to change this pencil note'],
    ['when the network is down', 'network', 'Vikunja can’t be reached'],
  ] as const)('%s an error slip shows and the pencil note stays as it is', async (_, how, reason) => {
    fake.fail('PATCH', /\/comments\/\d+$/, how)
    const user = await atTheLampsBack()
    await user.click(button('Cross out'))

    expect(await screen.findByRole('alert')).toHaveTextContent(`Pencil note not crossed out: ${reason}.`)
    expect(button('Cross out')).toBeEnabled()
    expect(within(pencilNoteWith('measure')).getByText('socket').closest('s')).toBeNull()
  })
})

test('when the pencil notes may not be read, the back says so and doesn’t speak of changing the card', async () => {
  render(<App />)
  const user = await logIn()
  fake.fail('GET', /\/comments$/, 403)
  await user.click(screen.getByRole('button', { name: 'Turn' }))

  expect(await screen.findByText('The pencil notes couldn’t be read: you don’t have permission to open this card.')).toBeInTheDocument()
})

test('when a pencil note may not be read before it is crossed out, the slip speaks of opening it', async () => {
  fake.fail('GET', /\/comments\/\d+$/, 403)
  const user = await atTheLampsBack()
  await user.click(within(pencilNoteWith('measure')).getByRole('button', { name: 'Cross out' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Pencil note not crossed out: you don’t have permission to open this pencil note.')
  expect(fake.writes).toEqual([])
})

test('when the pencil notes couldn’t be read, adding one reads them again', async () => {
  render(<App />)
  const user = await logIn()
  fake.fail('GET', /\/comments$/, 500)
  await user.click(screen.getByRole('button', { name: 'Turn' }))
  await screen.findByText(/^The pencil notes couldn’t be read/)
  fake.stopFailing()

  await user.type(field(), 'ask Bob{Enter}')

  expect(await screen.findByRole('list', { name: 'Pencil notes' })).toBeInTheDocument()
  await showsPencilNotes(3)
})

test('when the session has ended by the time a card is turned, the login card comes', async () => {
  render(<App />)
  const user = await logIn()
  fake.expireAccessTokens()
  fake.expireSession()

  await user.click(screen.getByRole('button', { name: 'Turn' }))
  expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
})
