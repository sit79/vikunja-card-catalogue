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
const drawers = () => within(screen.getByRole('navigation', { name: 'Drawers' }))
const tabs = () => within(screen.getByRole('navigation', { name: 'Cards in this drawer' }))

const taskItem = (text: string, checked: boolean) =>
  `<li data-checked="${checked}" data-task-id="x${text.length}" data-type="taskItem"><label><input type="checkbox"${checked ? ' checked="checked"' : ''}><span></span></label><div><p>${text}</p></div></li>`

let dropped: { id: number }

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      {
        title: 'Inbox',
        tasks: [
          {
            title: 'Rip the remaining CDs to FLAC.',
            labels: ['Music', 'Archive'],
            created: '2025-04-02T12:00:00Z',
            priority: 4,
            description:
              '<p>About <strong>forty</strong> discs left.</p><h2>Shelves</h2>' +
              `<ul data-type="taskList">${taskItem('Jazz shelf', true)}${taskItem('Classical', false)}${taskItem('Everything else', false)}</ul>` +
              '<ul><li><p>tag first</p></li></ul><ol><li><p>copy</p></li></ol>' +
              '<blockquote><p>Lossless or nothing.</p></blockquote><pre><code>flac -8 *.wav</code></pre>' +
              '<p>See <a href="https://example.org/flac">the FLAC docs</a>.</p>',
            comments: [
              { comment: '<p>started with jazz</p>', created: '2026-05-01T12:00:00Z' },
              { comment: '<p>jazz shelf done, classical next</p><p>maybe this weekend</p>', created: '2026-08-11T12:00:00Z' },
            ],
          },
          { title: 'Sort the drawer of old cables.', priority: 3 },
          { title: 'Renew the passport.', priority: 5 },
          { title: 'Oil the cutting boards.', priority: 9 },
        ],
      },
    ],
  })
  dropped = fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle three balls.'] }] })
})

describe('the full front of a card', () => {
  test('the imprint line shows cabinet › drawer, the year received and checklist progress', async () => {
    render(<App />)
    await logIn()

    expect(card()).toHaveTextContent('Board › Inbox, 2025. Checklist 1/3.')
  })

  test('the description is shown with its formatting', async () => {
    render(<App />)
    await logIn()

    const front = within(card())
    expect(front.getByText('forty').tagName).toBe('STRONG')
    expect(front.getByRole('heading', { name: 'Shelves' })).toBeInTheDocument()
    expect(front.getByText('tag first').closest('ul')).toBeInTheDocument()
    expect(front.getByText('copy').closest('ol')).toBeInTheDocument()
    expect(front.getByText('Lossless or nothing.').closest('blockquote')).toBeInTheDocument()
    expect(front.getByText('flac -8 *.wav').tagName).toBe('CODE')
    expect(front.getByRole('link', { name: 'the FLAC docs' })).toHaveAttribute('href', 'https://example.org/flac')
  })

  test('links in a description open in a new tab', async () => {
    render(<App />)
    await logIn()

    const link = within(card()).getByRole('link', { name: 'the FLAC docs' })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  test('checklist items show as checkboxes, ticked or not', async () => {
    render(<App />)
    await logIn()

    const front = within(card())
    expect(front.getByRole('checkbox', { name: 'Jazz shelf' })).toBeChecked()
    expect(front.getByRole('checkbox', { name: 'Classical' })).not.toBeChecked()
  })

  test('the see-also stands between the top line and the title and names the related cards', async () => {
    fake.relate('Rip the remaining CDs to FLAC.', 'related', 'Oil the cutting boards.')
    fake.relate('Rip the remaining CDs to FLAC.', 'blocked', 'Renew the passport.')
    render(<App />)
    await logIn()

    // The top line: the call number, then the priority dropdown with all its options.
    expect(card()).toHaveTextContent(/MUSIC 1 R\d+\*Priority.*Cf\. #3, #4\.\s*Rip the remaining CDs/)
    expect(within(card()).getByRole('group', { name: 'See also' })).toHaveTextContent('Cf. #3, #4.')
  })

  test('a card without related cards has no see-also, and its labels show only in the call number', async () => {
    render(<App />)
    await logIn()

    expect(card()).toHaveTextContent(/MUSIC 1 R\d\d/)
    expect(card()).not.toHaveTextContent(/Cf\.|Archive|I\. Title/)
    expect(within(card()).queryByRole('group', { name: 'See also' })).not.toBeInTheDocument()
  })

  test('a change to the card brings its see-also up to date', async () => {
    fake.relate('Rip the remaining CDs to FLAC.', 'related', 'Oil the cutting boards.')
    render(<App />)
    const user = await logIn()
    expect(card()).toHaveTextContent('Cf. #4.')
    // Meanwhile, in Vikunja's own frontend.
    fake.relate('Rip the remaining CDs to FLAC.', 'related', 'Renew the passport.')
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'Low')
    await screen.findByText('Priority set to Low.')

    expect(fake.task('Rip the remaining CDs to FLAC.').priority).toBe(1)
    expect(card()).toHaveTextContent('Cf. #3, #4.')
  })

  test('a related card that is withdrawn is named with its new number and a dagger', async () => {
    fake.relate('Rip the remaining CDs to FLAC.', 'related', 'Renew the passport.')
    render(<App withdrawalCabinet={(username) => (username === 'ada' ? dropped.id : null)} />)
    const user = await logIn()
    await user.click(tabs().getByRole('button', { name: /Renew the passport/ }))
    expect(card()).toHaveTextContent('Cf. #1.')

    await user.click(screen.getByRole('button', { name: 'Withdraw to “Dropped”' }))
    await screen.findByText('Withdrawn to Dropped.')
    await user.click(tabs().getByRole('button', { name: /Rip the remaining/ }))

    expect(fake.whereIs('Renew the passport.')).toMatchObject({ project: 'Dropped', index: 2 })
    expect(card()).toHaveTextContent('Cf. #2†.')
    expect(within(card()).getByRole('button', { name: 'Dropped #2: Renew the passport.' })).toBeInTheDocument()
  })

  test('a card with pencil notes has a pencil asterisk after its call number, and no longer shows what they say', async () => {
    render(<App />)
    await logIn()

    const asterisk = within(card()).getByRole('img', { name: 'Has pencil notes' })
    expect(asterisk).toHaveTextContent(/^\*$/)
    expect(asterisk).toHaveAttribute('title', 'Has pencil notes')
    expect(asterisk.parentElement).toHaveTextContent(/^MUSIC 1 R\d\d\*$/)
    expect(card()).not.toHaveTextContent('jazz shelf done')
  })

  test('a card without pencil notes has no pencil asterisk', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(tabs().getByRole('button', { name: /Sort the drawer/ }))

    expect(within(card()).queryByRole('img', { name: 'Has pencil notes' })).not.toBeInTheDocument()
  })

  test('the tab of a card with pencil notes has the pencil asterisk after the card number, other tabs don’t', async () => {
    render(<App />)
    await logIn()

    const tab = tabs().getByRole('button', { name: /Rip the remaining/ })
    expect(tab).toHaveTextContent(/^#1\*Rip/)
    expect(within(tab).getByRole('img', { name: 'Has pencil notes' })).toHaveAttribute('title', 'Has pencil notes')
    expect(within(tabs().getByRole('button', { name: /Sort the drawer/ })).queryByRole('img', { name: 'Has pencil notes' })).not.toBeInTheDocument()
  })

  test('Urgent shows a red signal clip on the card and its tab', async () => {
    render(<App />)
    await logIn()

    expect(within(card()).getByRole('img', { name: 'Signal clip: Urgent' })).toHaveStyle({ background: '#c0392b' })
    const tab = tabs().getByRole('button', { name: /Rip the remaining/ })
    expect(within(tab).getByRole('img', { name: 'Signal clip: Urgent' })).toHaveStyle({ background: '#c0392b' })
    expect(screen.queryByText('DO NOW', { selector: '.stamp-do-now' })).not.toBeInTheDocument()
  })

  test('High shows an orange signal clip', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(tabs().getByRole('button', { name: /Sort the drawer/ }))

    expect(within(card()).getByRole('img', { name: 'Signal clip: High' })).toHaveStyle({ background: '#d9822b' })
  })

  test('DO NOW shows a red signal clip and the DO NOW stamp', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(tabs().getByRole('button', { name: /Renew the passport/ }))

    expect(within(card()).getByRole('img', { name: 'Signal clip: DO NOW' })).toHaveStyle({ background: '#c0392b' })
    expect(within(card()).getByText('DO NOW', { selector: '.stamp-do-now' })).toBeInTheDocument()
  })

  test('a priority Vikunja does not know shows no signal clip', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(tabs().getByRole('button', { name: /Oil the cutting/ }))

    expect(within(card()).queryByRole('img', { name: /Signal clip/ })).not.toBeInTheDocument()
    expect(within(tabs().getByRole('button', { name: /Oil the cutting/ })).queryByRole('img')).not.toBeInTheDocument()
  })

  test('cards in the withdrawal cabinet show the red WITHDRAWN stamp', async () => {
    render(<App withdrawalCabinet={(username) => (username === 'ada' ? dropped.id : null)} />)
    const user = await logIn()

    expect(screen.getByTestId('stamp')).not.toHaveClass('stamp-withdrawn')
    await user.click(within(screen.getByRole('group', { name: 'Cabinets' })).getByRole('button', { name: 'Dropped' }))
    await drawers().findByRole('button', { name: /Dropped/ })

    expect(screen.getByTestId('stamp')).toHaveTextContent('Withdrawn')
    expect(screen.getByTestId('stamp')).toHaveClass('stamp-withdrawn')
  })

  test('without a withdrawal cabinet no card is stamped Withdrawn', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(within(screen.getByRole('group', { name: 'Cabinets' })).getByRole('button', { name: 'Dropped' }))
    await drawers().findByRole('button', { name: /Dropped/ })

    expect(screen.getByTestId('stamp')).not.toHaveTextContent('Withdrawn')
  })
})

describe('description safety and images', () => {
  test('a checklist box follows the item’s data-checked, as Vikunja’s editor does', async () => {
    fake.task('Rip the remaining CDs to FLAC.').description =
      '<ul data-type="taskList">' +
      '<li data-checked="true" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Ticked</p></div></li>' +
      '<li data-checked="false" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Open</p></div></li>' +
      '</ul>'
    render(<App />)
    await logIn()

    expect(within(card()).getByRole('checkbox', { name: 'Ticked' })).toBeChecked()
    expect(within(card()).getByRole('checkbox', { name: 'Open' })).not.toBeChecked()
  })

  test('scripts and event handlers in a description are removed', async () => {
    fake.task('Rip the remaining CDs to FLAC.').description =
      '<p>hello</p><img src="https://example.org/x.png" alt="x" onerror="window.__hacked = 1"><script>window.__hacked = 2</script>'
    render(<App />)
    await logIn()

    expect(card().querySelector('script')).toBeNull()
    expect(within(card()).getByRole('img', { name: 'x' })).not.toHaveAttribute('onerror')
    expect((window as { __hacked?: number }).__hacked).toBeUndefined()
  })

  test('inline styles in a description are removed', async () => {
    fake.task('Rip the remaining CDs to FLAC.').description = '<p style="position: fixed; inset: 0">covering everything</p>'
    render(<App />)
    await logIn()

    expect(within(card()).getByText('covering everything')).not.toHaveAttribute('style')
  })

  test('an image from the web is shown as it is', async () => {
    fake.task('Rip the remaining CDs to FLAC.').description = '<p><img src="https://example.org/shelf.png" alt="The shelf"></p>'
    render(<App />)
    await logIn()

    expect(within(card()).getByRole('img', { name: 'The shelf' })).toHaveAttribute('src', 'https://example.org/shelf.png')
  })

  test('an image attached in Vikunja is loaded with the login and shown', async () => {
    const task = fake.task('Rip the remaining CDs to FLAC.')
    const attachment = fake.addAttachment(task.id, 'shelf.png')
    task.description = `<p><img src="http://vikunja.example:3456/api/v2/tasks/${task.id}/attachments/${attachment}" alt="The shelf"></p>`
    render(<App />)
    await logIn()

    const img = within(card()).getByRole('img', { name: 'The shelf' })
    await waitFor(() => expect(img.getAttribute('src')).toMatch(/^blob:/))
    expect(fake.requests).toContainEqual({ method: 'GET', path: `/api/v2/tasks/${task.id}/attachments/${attachment}` })
  })
})
