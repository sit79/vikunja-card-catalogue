import { render, screen, within } from '@testing-library/react'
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
const box = (name: string) => within(card()).getByRole('checkbox', { name })

// As Vikunja's editor stores it, plus an entity another client might have written: a parser would rewrite it.
const before =
  '<p>Before it goes on the classifieds (serial A&#45;12):</p><ul data-type="taskList">' +
  '<li data-checked="true" data-task-id="k2HcR0_y" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Copy the home folder to the NAS</p></div></li>' +
  '<li data-checked="false" data-task-id="UXwtLhvM" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Export the <em>browser</em> bookmarks</p></div></li>' +
  '<li data-checked="false" data-task-id="Zq81mPxa" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Wipe the disk properly</p></div></li>' +
  '</ul><p></p>'

const TITLE = 'Back up the old laptop before selling it.'

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [{ title: 'Inbox', tasks: [{ title: TITLE, created: '2026-12-02T12:00:00Z', description: before }] }],
  })
})

describe('ticking checklist items', () => {
  test('clicking a box ticks the item in Vikunja, changing nothing else in the description', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(box('Export the browser bookmarks'))

    expect(await screen.findByText('Ticked “Export the browser bookmarks”.')).toBeInTheDocument()
    const ticked = before.replace(
      '<li data-checked="false" data-task-id="UXwtLhvM" data-type="taskItem"><label><input type="checkbox">',
      '<li data-checked="true" data-task-id="UXwtLhvM" data-type="taskItem"><label><input type="checkbox" checked="checked">',
    )
    expect(fake.task(TITLE).description).toBe(ticked)
    expect(fake.writes).toEqual([expect.objectContaining({ method: 'PATCH', contentType: 'application/merge-patch+json', body: { description: ticked } })])
    expect(box('Export the browser bookmarks')).toBeChecked()
    expect(card()).toHaveTextContent('Board › Inbox, 2026. Checklist 2/3.')
  })

  describe('stored without boxes or text blocks, as other clients write them', () => {
    // As seen on a real card: Vikunja keeps it as sent.
    const bare =
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Sharpen the plan</p></li>' +
      '<li data-type="taskItem" data-checked="false"><p>Read the <em>terms</em> &#45; twice</p><ul data-type="taskList">' +
      '<li data-type="taskItem" data-checked="false"><p>Take notes</p></li></ul></li></ul>'

    beforeEach(() => { fake.task(TITLE).description = bare })

    test('every item has its box, named after it', async () => {
      render(<App />)
      await logIn()
      expect(box('Sharpen the plan')).toBeChecked()
      expect(box('Read the terms - twice')).not.toBeChecked()
      expect(box('Take notes')).not.toBeChecked()
      expect(within(card()).getAllByRole('checkbox')).toHaveLength(3)
      expect(card()).toHaveTextContent('Checklist 1/3.')
    })

    test('ticking changes only the item’s data-checked; no box is written', async () => {
      render(<App />)
      const user = await logIn()
      await user.click(box('Read the terms - twice'))

      expect(await screen.findByText('Ticked “Read the terms - twice”.')).toBeInTheDocument()
      expect(box('Read the terms - twice')).toBeChecked()
      expect(box('Take notes')).not.toBeChecked()
      expect(fake.task(TITLE).description).toBe(bare.replace('data-checked="false"><p>Read', 'data-checked="true"><p>Read'))
    })

    test('clicking an item’s text ticks that item', async () => {
      render(<App />)
      const user = await logIn()
      await user.click(within(card()).getByText('Take notes'))

      expect(await screen.findByText('Ticked “Take notes”.')).toBeInTheDocument()
      expect(box('Take notes')).toBeChecked()
      expect(box('Read the terms - twice')).not.toBeChecked()
    })
  })

  test('clicking the item’s text ticks it too', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(within(card()).getByText('Wipe the disk properly'))

    expect(await screen.findByText('Ticked “Wipe the disk properly”.')).toBeInTheDocument()
    expect(box('Wipe the disk properly')).toBeChecked()
    expect(card()).toHaveTextContent('Checklist 2/3.')
  })

  test('clicking a ticked item unticks it', async () => {
    render(<App />)
    const user = await logIn()

    await user.click(box('Copy the home folder to the NAS'))

    expect(await screen.findByText('Unticked “Copy the home folder to the NAS”.')).toBeInTheDocument()
    expect(box('Copy the home folder to the NAS')).not.toBeChecked()
    expect(card()).toHaveTextContent('Checklist 0/3.')
    expect(fake.task(TITLE).description).toContain(
      '<li data-checked="false" data-task-id="k2HcR0_y" data-type="taskItem"><label><input type="checkbox"><span></span>',
    )
  })

  test('the box changes only once Vikunja has accepted the change, and waits meanwhile', async () => {
    fake.delay('PATCH', /^\/tasks\/\d+$/)
    render(<App />)
    const user = await logIn()

    await user.click(box('Wipe the disk properly'))

    expect(box('Wipe the disk properly')).not.toBeChecked()
    expect(box('Export the browser bookmarks')).toBeDisabled()
    expect(card()).toHaveTextContent('Checklist 1/3.')
    await user.click(within(card()).getByText('Copy the home folder to the NAS'))

    fake.release()
    expect(await screen.findByText('Ticked “Wipe the disk properly”.')).toBeInTheDocument()
    expect(box('Wipe the disk properly')).toBeChecked()
    expect(box('Export the browser bookmarks')).toBeEnabled()
    expect(box('Copy the home folder to the NAS')).toBeChecked()
    expect(fake.writes).toHaveLength(1)
  })

  test('clicking a nested item ticks that item, not its parent', async () => {
    fake.task(TITLE).description =
      '<ul data-type="taskList"><li data-checked="false" data-task-id="p" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Sell the laptop</p>' +
      '<ul data-type="taskList"><li data-checked="false" data-task-id="c" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Take photos</p></div></li></ul>' +
      '</div></li></ul>'
    render(<App />)
    const user = await logIn()

    await user.click(within(card()).getByText('Take photos'))

    expect(await screen.findByText('Ticked “Take photos”.')).toBeInTheDocument()
    expect(box('Take photos')).toBeChecked()
    expect(box('Sell the laptop')).not.toBeChecked()
  })

  test('a checklist the catalogue can’t tick safely is left alone, with an error slip', async () => {
    fake.task(TITLE).description =
      '<ul data-type="taskList"><li title="a>b" data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Odd one</p></div></li></ul>'
    render(<App />)
    const user = await logIn()

    await user.click(box('Odd one'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Checklist not changed: this checklist can’t be ticked here; tick it in Vikunja.')
    expect(fake.writes).toEqual([])
  })

  test('a save does not redraw the description: the clicked box stays on screen, disabled', async () => {
    fake.delay('PATCH', /^\/tasks\/\d+$/)
    render(<App />)
    const user = await logIn()
    const exportBox = box('Export the browser bookmarks')

    await user.click(exportBox)

    expect(exportBox).toBeDisabled()
    expect(exportBox).toBeInTheDocument()
    fake.release()
    await screen.findByText('Ticked “Export the browser bookmarks”.')
  })

  test('an item the sanitiser hides never gets ticked in place of the one clicked', async () => {
    // DOMPurify drops an <svg>'s foreignObject with its content, so the card shows one item where the stored HTML has two.
    fake.task(TITLE).description =
      '<svg><foreignObject><ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Hidden</p></div></li></ul></foreignObject></svg>' +
      '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Visible</p></div></li></ul>'
    render(<App />)
    const user = await logIn()

    await user.click(box('Visible'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Checklist not changed: this checklist can’t be ticked here; tick it in Vikunja.')
    expect(fake.writes).toEqual([])
  })

  test('a link inside an item opens without ticking it', async () => {
    fake.task(TITLE).description = before.replace('Wipe the disk properly', 'Wipe it, see <a href="https://example.org/wipe">how</a>')
    render(<App />)
    const user = await logIn()

    const link = within(card()).getByRole('link', { name: 'how' })
    link.addEventListener('click', (e) => e.preventDefault())
    await user.click(link)

    expect(fake.writes).toEqual([])
  })
})

describe('when Vikunja refuses a tick', () => {
  test('an error slip shows and the box stays as Vikunja has it', async () => {
    fake.fail('PATCH', /^\/tasks\/\d+$/, 403)
    render(<App />)
    const user = await logIn()

    await user.click(box('Export the browser bookmarks'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Checklist not changed: you don’t have permission to change this card.')
    expect(box('Export the browser bookmarks')).not.toBeChecked()
    expect(card()).toHaveTextContent('Checklist 1/3.')
    expect(fake.task(TITLE).description).toBe(before)
  })
})
