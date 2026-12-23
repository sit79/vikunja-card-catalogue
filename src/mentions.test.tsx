import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn as logInAsAda } from './test/logIn'

async function logIn() {
  const user = await logInAsAda()
  await screen.findByRole('heading', { level: 1 })
  return user
}

const card = () => screen.getByRole('article')
/** A mention as Vikunja's editor stores it: the name is only in an attribute. */
const bob = '<mention-user data-id="bob" data-label="Bob B." data-mention-suggestion-char="@"></mention-user>'
const description =
  `<p>Ask ${bob} about it</p><ul data-type="taskList">` +
  `<li data-checked="false" data-task-id="a" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Call ${bob}</p></div></li></ul>`

beforeEach(() => {
  fake.addUser({ username: 'bot-claude', password: 'beep boop' })
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [{ title: 'Inbox', tasks: [{ title: 'Lend out the drill.', description, comments: [{ comment: `<p>${bob} has it</p>`, created: '2026-04-01T12:00:00Z', author: 'bot-claude' }] }] }],
  })
})

test('a mention shows the user’s name in the description and in the pencil note on the front', async () => {
  render(<App />)
  await logIn()

  expect(within(card()).getByText(/^Ask/)).toHaveTextContent('Ask @Bob B. about it')
  expect(screen.getByTestId('pencil-note')).toHaveTextContent('@Bob B. has it')
})

test('and in the pencil notes on the back and the quote of a reply', async () => {
  render(<App />)
  const user = await logIn()
  await user.click(screen.getByRole('button', { name: 'Turn over' }))

  expect(await screen.findByRole('list', { name: 'Pencil notes' })).toHaveTextContent('@Bob B. has it')
  await user.click(screen.getByRole('button', { name: 'Reply' }))
  await user.type(screen.getByLabelText('Reply to bot-claude'), 'good')
  await user.click(screen.getByRole('button', { name: 'Add' }))

  await screen.findByText(/^Pencil note added/)
  expect(fake.task('Lend out the drill.').comments.at(-1)!.comment).toBe('<blockquote><p>@Bob B. has it</p></blockquote><p>good</p>')
})

test('a checklist item with a mention can be ticked, and the mention stays as Vikunja stored it', async () => {
  render(<App />)
  const user = await logIn()

  await user.click(within(card()).getByRole('checkbox', { name: 'Call @Bob B.' }))

  expect(await screen.findByText('Ticked “Call @Bob B.”.')).toBeInTheDocument()
  expect(fake.task('Lend out the drill.').description).toBe(
    description.replace('data-checked="false"', 'data-checked="true"').replace('<input type="checkbox">', '<input type="checkbox" checked="checked">'),
  )
})

test('markup in a mention’s name stays text', async () => {
  fake.task('Lend out the drill.').description = '<p>Ask <mention-user data-id="x" data-label="&lt;img src=x onerror=alert(1)&gt;" onclick="alert(1)"></mention-user></p>'
  render(<App />)
  await logIn()

  expect(within(card()).getByText(/^@<img/)).toBeInTheDocument()
  expect(card().querySelector('.description img, .description [onclick]')).toBeNull()
})
