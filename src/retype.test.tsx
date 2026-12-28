import { render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn as logInAsAda } from './test/logIn'
import { putCursorAfter, selectText } from './test/typing'

async function logIn() {
  const user = await logInAsAda()
  await screen.findByRole('heading', { level: 1, name: 'Board' })
  return user
}

async function openRetype() {
  render(<App />)
  const user = await logIn()
  await user.click(screen.getByRole('button', { name: 'Retype title & description' }))
  return user
}

const card = () => screen.getByRole('article')
const title = () => within(card()).getByRole('textbox', { name: 'Title' })
const description = () => within(card()).getByRole('textbox', { name: 'Description' })
const key = (name: string) => within(within(card()).getByRole('toolbar', { name: 'Formatting' })).getByRole('button', { name })
const save = () => within(card()).getByRole('button', { name: 'Save card' })
const cancel = () => within(card()).getByRole('button', { name: 'Cancel' })

const TITLE = 'Replace the silicone seal around the bathtub.'
const DESCRIPTION = '<p>Old seal is greying at the corners.</p>'

const select = (from: string, to?: string) => selectText(description(), from, to)
const cursorAfter = (text: string) => putCursorAfter(description(), text)

const stored = () => fake.tasks[0].description

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [{ title: 'Open', tasks: [{ title: TITLE, description: DESCRIPTION }, 'Oil the wooden cutting boards.'] }, { title: 'Done' }],
  })
})

describe('retyping the title', () => {
  test('Save card sends only the title and shows the retyped card', async () => {
    const id = fake.task(TITLE).id
    const user = await openRetype()
    expect(card()).toHaveAccessibleName('Retyping card #1')
    expect(title()).toHaveValue(TITLE)
    expect(title()).toHaveFocus()

    await user.clear(title())
    await user.type(title(), 'Reseal the bathtub.')
    await user.click(save())

    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(card()).toHaveAccessibleName('Card #1')
    expect(card()).toHaveTextContent('Reseal the bathtub.')
    expect(fake.writes).toEqual([
      { method: 'PATCH', path: `/api/v2/tasks/${id}`, contentType: 'application/merge-patch+json', body: { title: 'Reseal the bathtub.' } },
    ])
  })

  test('once it is saved, the typewriter doesn’t work again before it is put away', async () => {
    const user = await openRetype()
    await user.type(title(), ' Soon.')
    const seen: string[] = []
    const look = () => {
      const button = screen.queryByRole<HTMLButtonElement>('button', { name: 'Save card' })
      const now = !button ? 'put away' : button.disabled ? 'waits' : 'works'
      if (now !== seen.at(-1)) seen.push(now)
    }
    const observer = new MutationObserver(look)
    observer.observe(document.body, { subtree: true, childList: true, attributes: true })
    await user.click(save())
    await waitFor(() => expect(card()).toHaveAccessibleName('Card #1'))
    observer.disconnect()
    expect(seen.slice(seen.indexOf('waits'))).toEqual(['waits', 'put away'])
  })

  test('the emoji at the start of the title is hidden and kept', async () => {
    const id = fake.task(TITLE).id
    fake.task(TITLE).title = `🏠 ${TITLE}`
    const user = await openRetype()
    expect(title()).toHaveValue(TITLE)

    await user.clear(title())
    await user.click(save())
    expect(await screen.findByRole('alert')).toHaveTextContent('Card not retyped: the title is empty.')

    await user.type(title(), 'Reseal the bathtub.')
    await user.click(save())

    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(card()).toHaveTextContent('Reseal the bathtub.')
    expect(screen.queryByText(/🏠/)).not.toBeInTheDocument()
    expect(fake.tasks.find((t) => t.id === id)?.title).toBe('🏠 Reseal the bathtub.')
  })

  test('an empty title is refused before any call, and the view stays', async () => {
    const user = await openRetype()
    const calls = fake.requests.length

    await user.clear(title())
    await user.type(title(), '   ')
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card not retyped: the title is empty.')
    expect(title()).toHaveFocus()
    expect(fake.requests).toHaveLength(calls)
  })
})

// What Vikunja's editor stores for everything it can format.
const RICH =
  '<h1>Plan</h1><p>Some <strong>bold</strong>, <em>italic</em>, <u>underlined</u>, <s>struck</s>, H<sub>2</sub>O, m<sup>2</sup> and <code>code</code>.<br>New line.</p>' +
  '<ul><li><p>one</p><ul><li><p>nested</p></li></ul></li></ul><ol start="3"><li><p>three</p></li></ol>' +
  '<ul data-type="taskList"><li data-checked="true" data-task-id="k2HcR0_y" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Buy silicone</p></div></li>' +
  '<li data-checked="false" data-task-id="UXwtLhvM" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Remove the old bead</p></div></li></ul>' +
  '<blockquote data-comment-id="12"><p>quoted</p></blockquote><pre><code class="language-js">let a = 1\n  let b</code></pre><hr>' +
  '<p>See <a target="_blank" rel="noopener noreferrer nofollow" href="https://example.org/a">the guide</a>, <mention-user data-id="ada" data-label="Ada" data-mention-suggestion-char="@"></mention-user></p>' +
  '<img data-src="http://tasks.example/api/v1/tasks/7/attachments/3" src="#" alt="the bath" id="tiptap-image-7-3">' +
  '<table style="min-width: 50px;"><colgroup><col style="min-width: 25px;"><col style="min-width: 25px;"></colgroup><tbody><tr><th><p>a</p></th><td data-background-color="#ff0000" style="background-color: rgb(255, 0, 0);"><p>b</p></td></tr></tbody></table>' +
  '<p>The end</p>'

describe('retyping the description', () => {
  test.each([
    ['everything Vikunja can format', RICH],
    ['a closing checklist without ids, as other clients write it', '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Scraper</p></div></li></ul>'],
    ['HTML with line breaks between the blocks', '<p>One</p>\n<ul>\n<li>two</li>\n</ul>\n'],
    ['no description', ''],
  ])('opening and saving it unchanged sends nothing: %s', async (_name, html) => {
    fake.tasks[0].description = html
    const user = await openRetype()

    await user.click(description())
    await user.click(save())

    await waitFor(() => expect(card()).toHaveAccessibleName('Card #1'))
    expect(fake.writes).toEqual([])
    expect(screen.queryByText('Retyped.')).not.toBeInTheDocument()
  })

  test('typing in it saves the description as HTML and leaves all other formatting as it was', async () => {
    fake.tasks[0].description = RICH
    const user = await openRetype()

    cursorAfter('The end')
    await user.keyboard('!')
    await user.click(save())

    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(fake.writes.map((w) => w.body)).toEqual([{ description: RICH.replace('The end', 'The end!') }])
  })

  test('typing and taking it back again sends nothing', async () => {
    const user = await openRetype()
    cursorAfter('corners.')
    await user.click(key('Quote'))
    await user.click(key('Quote'))
    await user.click(save())
    await waitFor(() => expect(card()).toHaveAccessibleName('Card #1'))
    expect(fake.writes).toEqual([])
  })

  test.each([
    ['Bold', '<p><strong>Old seal</strong> is greying at the corners.</p>'],
    ['Italic', '<p><em>Old seal</em> is greying at the corners.</p>'],
    ['Underline', '<p><u>Old seal</u> is greying at the corners.</p>'],
    ['Strikethrough', '<p><s>Old seal</s> is greying at the corners.</p>'],
    ['Code', '<p><code>Old seal</code> is greying at the corners.</p>'],
    ['Heading', '<h2>Old seal is greying at the corners.</h2>'],
    ['Bullet list', '<ul><li><p>Old seal is greying at the corners.</p></li></ul>'],
    ['Numbered list', '<ol><li><p>Old seal is greying at the corners.</p></li></ol>'],
    ['Quote', '<blockquote><p>Old seal is greying at the corners.</p></blockquote>'],
  ])('the %s key formats the selected text', async (name, html) => {
    const user = await openRetype()
    select('Old seal')
    await user.click(key(name))
    expect(key(name)).toHaveAttribute('aria-pressed', 'true')
    await user.click(save())
    await screen.findByText('Retyped.')
    expect(stored().replace(/<p><\/p>$/, '')).toBe(html)
  })

  test('the Checklist key makes checklist items', async () => {
    const user = await openRetype()
    select('Old seal')
    await user.click(key('Checklist'))
    await user.click(save())
    await screen.findByText('Retyped.')
    expect(within(card()).getByRole('checkbox', { name: 'Old seal is greying at the corners.' })).not.toBeChecked()
    expect(stored()).toMatch(/<li data-checked="false" data-task-id="[^"]{8}" data-type="taskItem">/)
  })

  test('the Link key links the selected text to the address typed', async () => {
    const user = await openRetype()
    select('Old seal')
    await user.click(key('Link'))
    await user.type(screen.getByRole('textbox', { name: 'Link to' }), 'example.org/seal{Enter}')
    expect(fake.writes).toEqual([])
    await user.click(save())
    await screen.findByText('Retyped.')
    expect(stored()).toBe('<p><a target="_blank" rel="noopener noreferrer nofollow" href="https://example.org/seal">Old seal</a> is greying at the corners.</p>')
  })

  test.each([
    ['- [ ] ', false],
    ['[ ] ', false],
    ['- [x] ', true],
  ])('typing “%s” makes a checklist item', async (typed, checked) => {
    fake.tasks[0].description = ''
    const user = await openRetype()
    await user.click(description())
    await user.keyboard(`${typed.replace('[', '[[')}Scraper`)
    await user.click(save())
    await screen.findByText('Retyped.')
    const box = within(card()).getByRole('checkbox', { name: 'Scraper' })
    if (checked) expect(box).toBeChecked()
    else expect(box).not.toBeChecked()
    expect(stored()).toMatch(/^<ul data-type="taskList">/)
  })
})

/** The stored description in short: checklist items as [ ] or [x], without their ids and boxes, and without empty lines at the end. */
const inShort = () =>
  stored()
    .replace(/<ul data-type="taskList">/g, '<checklist>')
    .replace(/<li data-checked="(true|false)"[^>]*><label>.*?<\/label><div>/g, (_m, on) => (on === 'true' ? '<li>[x]' : '<li>[ ]'))
    .replace(/<\/div><\/li>/g, '</li>')
    .replace(/(<p><\/p>)+$/, '')

describe('a checklist item next to other lists', () => {
  const item = (text: string) => `<li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>${text}</p></div></li>`
  test.each([
    ['after a bullet list', '<ul><li><p>one</p></li><li><p>two</p></li></ul><p>x</p>', 'x', '{Backspace}- [[ ] new',
      '<ul><li><p>one</p></li><li><p>two</p></li></ul><checklist><li>[ ]<p>new</p></li></ul>'],
    ['in the middle of a bullet list', '<ul><li><p>one</p></li><li><p>two</p></li></ul>', 'one', '{Enter}[[ ] new',
      '<ul><li><p>one</p></li></ul><checklist><li>[ ]<p>new</p></li></ul><ul><li><p>two</p></li></ul>'],
    ['in a nested bullet list', '<ul><li><p>one</p><ul><li><p>in</p></li></ul></li></ul>', 'in', '{Enter}[[x] new',
      '<ul><li><p>one</p><ul><li><p>in</p></li></ul><checklist><li>[x]<p>new</p></li></ul></li></ul>'],
    ['right after a checklist', `<ul data-type="taskList">${item('one')}</ul><p>x</p>`, 'x', '{Backspace}- [[ ] new',
      '<checklist><li>[ ]<p>one</p></li><li>[ ]<p>new</p></li></ul>'],
    ['in a checklist', `<ul data-type="taskList">${item('one')}</ul>`, 'one', '{Enter}- [[ ] new',
      '<checklist><li>[ ]<p>one</p></li><li>[ ]<p>new</p></li></ul>'],
  ])('%s, only the line typed becomes one', async (_name, before, at, keys, after) => {
    fake.tasks[0].description = before
    const user = await openRetype()
    cursorAfter(at)
    await user.keyboard(keys)
    await user.click(save())
    await screen.findByText('Retyped.')
    expect(inShort()).toBe(after)
  })
})

describe('links', () => {
  test('only full addresses become links by themselves, as in Vikunja', async () => {
    fake.tasks[0].description = ''
    const user = await openRetype()
    await user.click(description())
    await user.keyboard('README.md and example.org or https://example.org/a ok')
    await user.click(save())
    await screen.findByText('Retyped.')
    expect(stored()).toBe('<p>README.md and example.org or <a target="_blank" rel="noopener noreferrer nofollow" href="https://example.org/a">https://example.org/a</a> ok</p>')
  })

  test('an address the editor can’t link is refused, and the field stays open', async () => {
    const user = await openRetype()
    cursorAfter('corners.')
    await user.click(key('Link'))
    await user.type(screen.getByRole('textbox', { name: 'Link to' }), 'things:///show{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('This kind of address can’t be linked.')
    expect(screen.getByRole('textbox', { name: 'Link to' })).toHaveValue('things:///show')
    expect(description().querySelector('a')).toBeNull()
  })

  test('an empty address takes the link off', async () => {
    fake.tasks[0].description = '<p>See <a href="https://example.org">the guide</a>.</p>'
    const user = await openRetype()
    cursorAfter('the gui')
    await user.click(key('Link'))
    await user.clear(screen.getByRole('textbox', { name: 'Link to' }))
    await user.click(screen.getByRole('button', { name: 'Set link' }))
    await user.click(save())
    await screen.findByText('Retyped.')
    expect(stored()).toBe('<p>See the guide.</p>')
  })
})

describe('images in the description', () => {
  test('an image stored inside the description survives a change', async () => {
    const inline = '<img src="data:image/png;base64,iVBORw0KGgo=" alt="dot">'
    fake.tasks[0].description = `${inline}<p>The end</p>`
    const user = await openRetype()
    cursorAfter('The end')
    await user.keyboard('!')
    await user.click(save())
    await screen.findByText('Retyped.')
    expect(stored()).toBe(`${inline}<p>The end!</p>`)
  })

  const image = (id: number) => `<p>Before</p><img data-src="http://tasks.example/api/v1/tasks/${fake.tasks[0].id}/attachments/${id}" src="#" alt="the bath" id="tiptap-image-1-3">`

  test('an image attached in Vikunja is shown on the front and in the Retype view', async () => {
    fake.tasks[0].description = image(fake.addAttachment(fake.tasks[0].id, 'bath.png'))
    render(<App />)
    const user = await logIn()
    await waitFor(() => expect(within(card()).getByRole('img', { name: 'the bath' })).toHaveAttribute('src', expect.stringMatching(/^blob:/)))

    await user.click(screen.getByRole('button', { name: 'Retype title & description' }))
    await waitFor(() => expect(within(description()).getByRole('img', { name: 'the bath' })).toHaveAttribute('src', expect.stringMatching(/^blob:/)))
  })
})

describe('Cancel', () => {
  test('discards the title and the description', async () => {
    const user = await openRetype()
    await user.type(title(), ' Soon.')
    select('Old seal')
    await user.click(key('Bold'))
    await user.click(cancel())

    expect(card()).toHaveAccessibleName('Card #1')
    expect(card()).toHaveTextContent(TITLE)
    expect(fake.writes).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Retype title & description' }))
    expect(title()).toHaveValue(TITLE)
    expect(description().querySelector('strong')).toBeNull()
  })
})

describe('while the card is in the typewriter', () => {
  test('nothing can take the card away until it is saved or cancelled', async () => {
    fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds' }] })
    const user = await openRetype()
    const away = () => [
      screen.getByRole('button', { name: /Oil the wooden/ }),
      screen.getByRole('button', { name: /^Done.*cards$/ }),
      screen.getByRole('button', { name: 'Garden' }),
      screen.getByRole('button', { name: 'Beds' }),
    ]
    away().forEach((b) => expect(b).toBeDisabled())
    expect(screen.queryByRole('button', { name: 'Next card' })).not.toBeInTheDocument()
    await user.click(cancel())
    away().forEach((b) => expect(b).toBeEnabled())
  })

  test('its controls wait while Vikunja saves', async () => {
    fake.delay('PATCH', /^\/tasks\/\d+$/)
    const user = await openRetype()
    await user.type(title(), ' Soon.')
    await user.click(save())
    expect(save()).toBeDisabled()
    expect(cancel()).toBeDisabled()
    expect(key('Bold')).toBeDisabled()
    expect(description()).toHaveAttribute('contenteditable', 'false')
    fake.release()
    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
  })
})

describe('when Vikunja refuses', () => {
  test.each([
    ['without permission', 403, 'Card not retyped: you don’t have permission to change this card.'],
    ['when the network is down', 'network', 'Card not retyped: Vikunja can’t be reached.'],
  ] as const)('%s an error slip shows and what was typed stays', async (_name, how, message) => {
    fake.fail('PATCH', /^\/tasks\/\d+$/, how)
    const user = await openRetype()
    await user.type(title(), ' Soon.')
    select('Old seal')
    await user.click(key('Bold'))
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(title()).toHaveValue(`${TITLE} Soon.`)
    expect(description().querySelector('strong')).toHaveTextContent('Old seal')
    expect(save()).toBeEnabled()

    fake.stopFailing()
    await user.click(save())
    expect(await screen.findByText('Retyped.')).toBeInTheDocument()
    expect(fake.tasks[0].title).toBe(`${TITLE} Soon.`)
  })

  test('the card may not be read before it is saved: the slip speaks of opening it, and nothing is sent', async () => {
    fake.fail('GET', /^\/tasks\/\d+$/, 403)
    const user = await openRetype()
    await user.type(title(), ' Soon.')
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card not retyped: you don’t have permission to open this card.')
    expect(fake.writes).toEqual([])
  })

  test('a description changed elsewhere since the drawer was read is not overwritten', async () => {
    const user = await openRetype()
    fake.tasks[0].description = '<p>Changed in Vikunja.</p>'
    select('Old seal')
    await user.click(key('Bold'))
    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Card not retyped: the card was changed in Vikunja meanwhile; copy your text and reload the page.')
    expect(stored()).toBe('<p>Changed in Vikunja.</p>')
    expect(fake.writes).toEqual([])
    expect(description().querySelector('strong')).toHaveTextContent('Old seal')
  })
})
