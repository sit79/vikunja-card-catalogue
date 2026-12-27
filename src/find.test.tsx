import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn as logInAsAda } from './test/logIn'
import { allowMotion, onHomeScreen, onPhone } from './test/media'

const PLUMBER = 'Call the plumber.'
const ANTENNA = 'Repair the antenna.'
const FENCE = 'Paint the fence.'
const MAST = 'Oil the antenna mast.'
const COAX = 'Buy coax.'
const KETTLE = 'Descale the kettle.'

const card = () => screen.getByRole('article')
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const where = () => screen.getByTestId('where').textContent
const drawers = () => within(screen.getByRole('navigation', { name: 'Drawers' })).getAllByRole('button').map((b) => b.textContent)
const drawer = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Drawers' })).getByRole('button', { name })
const tabs = () => within(screen.getByRole('navigation', { name: 'Cards in this drawer' })).queryAllByRole('button').map((b) => b.textContent!.match(/#\d+/)![0])
const sheet = () => within(screen.getByRole('dialog', { name: 'Find a card' }))
const words = () => sheet().getByRole('textbox', { name: 'Card number or words' })
const show = () => sheet().getByRole('button', { name: /^(Show (\d|card)|No card found)/ })
const line = () => screen.queryByRole('button', { name: /^Found:/ })
const ALL = ['Inbox1 card', 'Open3 cards', 'Doing1 card', 'Empty0 cards', 'Done1 card']

let dropped: { id: number }

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Inbox', tasks: [PLUMBER] },
      { title: 'Open', tasks: [{ title: ANTENNA, labels: ['Radio'], priority: 3 }, { title: FENCE, labels: ['Home'], priority: 3 }, { title: MAST, labels: ['Home', 'Radio'], priority: 4 }] },
      { title: 'Doing', tasks: [{ title: COAX, description: '<p>For the antenna.</p>', labels: ['Radio'] }] },
      { title: 'Empty' },
      { title: 'Done', tasks: [KETTLE] },
    ],
  })
  fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds', tasks: ['Mulch around the antenna.'] }] })
  dropped = fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle.'] }] })
})

/** The app at card #1, the only one in the Inbox drawer. */
async function openCatalogue() {
  render(<App withdrawalCabinet={() => dropped.id} />)
  const user = await logInAsAda()
  await screen.findByRole('article')
  return user
}

/** Opens the Find sheet, types into it and presses Enter. */
async function find(user: UserEvent, text: string) {
  await user.click(button('Find a card'))
  await user.clear(words())
  await user.type(words(), `${text}{Enter}`)
}

/** The app with a filter on: “antenna” finds #2 and #4 in Open and #5 in Doing. */
async function withAntennas() {
  const user = await openCatalogue()
  await find(user, 'antenna')
  expect(line()).toHaveTextContent('Found: “antenna” · 3 cards')
  return user
}

describe('a single match', () => {
  test('comes on view in its drawer, with the whole cabinet around it, without asking Vikunja', async () => {
    const user = await openCatalogue()
    const asked = fake.requests.length
    await user.click(button('Find a card'))
    expect(words()).toHaveFocus()
    await user.type(words(), '#04')
    expect(show()).toHaveTextContent('Show card #4')
    await user.click(show())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(card()).toHaveTextContent(MAST)
    expect(card()).toHaveFocus()
    expect(where()).toBe('Open drawer · Card 3 of 3')
    expect(drawers()).toEqual(ALL)
    expect(line()).not.toBeInTheDocument()
    expect(fake.requests).toHaveLength(asked)
  })
})

describe('a filter', () => {
  test('shows only the found cards, in all drawers, tabs and counts, and goes around them', async () => {
    const user = await withAntennas()

    expect(card()).toHaveTextContent(ANTENNA)
    expect(card()).toHaveFocus()
    expect(where()).toBe('Open drawer · Card 1 of 2')
    expect(drawers()).toEqual(['Inbox0 cards', 'Open2 cards', 'Doing1 card', 'Empty0 cards', 'Done0 cards'])
    expect(tabs()).toEqual(['#2', '#4'])
    await user.click(button('Next card'))
    expect(card()).toHaveTextContent(MAST)
    await user.click(button('Next card'))
    expect(card()).toHaveTextContent(ANTENNA)
    await user.click(drawer(/^Doing/))
    expect(card()).toHaveTextContent(COAX)
  })

  test('a drawer without any is dimmed and says so, and can still be opened', async () => {
    const user = await withAntennas()
    expect(drawer(/^Inbox/)).toHaveClass('drw-none-found')
    expect(drawer(/^Open/)).not.toHaveClass('drw-none-found')

    await user.click(drawer(/^Inbox/))
    expect(screen.getByText('No card found in this drawer.')).toBeInTheDocument()
    expect(where()).toBe('Inbox drawer · No card found')
    expect(button('Find a card')).toBeEnabled()
  })

  test('× shows all cards again, at the card on view, which gets the focus', async () => {
    const user = await withAntennas()
    await user.click(button('Next card'))
    await user.click(button('Show all cards'))

    expect(line()).not.toBeInTheDocument()
    expect(card()).toHaveTextContent(MAST)
    expect(card()).toHaveFocus()
    expect(where()).toBe('Open drawer · Card 3 of 3')
    expect(drawers()).toEqual(ALL)
    expect(drawer(/^Empty/)).not.toHaveClass('drw-none-found')
  })

  test('a drawer opened again is at its first found card, where × leaves the user', async () => {
    const user = await openCatalogue()
    await user.click(button('Find a card'))
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Label' }), 'Home')
    await user.click(show())
    await user.click(drawer(/^Inbox/))
    await user.click(drawer(/^Open/))
    expect(card()).toHaveTextContent(FENCE)
    await user.click(button('Show all cards'))
    expect(card()).toHaveTextContent(FENCE)
  })

  test('× leaves the user at a card that was refiled into the drawer they had gone on to', async () => {
    const user = await withAntennas()
    fake.delay('PUT', /\/buckets\/\d+\/tasks$/)
    await user.click(button('Inbox'))
    await user.click(drawer(/^Inbox/))
    expect(screen.getByText('No card found in this drawer.')).toBeInTheDocument()
    fake.release()
    await waitFor(() => expect(card()).toHaveTextContent(ANTENNA))
    await user.click(button('Show all cards'))
    expect(tabs()).toEqual(['#1', '#2'])
    expect(card()).toHaveTextContent(ANTENNA)
  })

  test('× in a drawer whose last found card was withdrawn shows the card that lay behind it', async () => {
    // “paint” finds #3 in Open and #5 in Doing.
    fake.task(COAX).title = 'Buy paint.'
    const user = await openCatalogue()
    await find(user, 'paint')
    expect(card()).toHaveTextContent(FENCE)
    await user.click(button('Withdraw to “Dropped”'))
    expect(await screen.findByText('No card found in this drawer.')).toBeInTheDocument()
    await user.click(button('Show all cards'))
    expect(tabs()).toEqual(['#2', '#4'])
    expect(card()).toHaveTextContent(MAST)
  })

  test('its line opens the Find sheet with the words selected, so that typing replaces them', async () => {
    const user = await withAntennas()
    await user.click(line()!)
    await user.keyboard('fence')
    expect(words()).toHaveValue('fence')
  })

  test('its label can be taken away in the Find sheet even if no card has it any more', async () => {
    const user = await openCatalogue()
    await user.click(button('Find a card'))
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Label' }), 'Home')
    await user.click(show())
    await user.click(button('Withdraw to “Dropped”'))
    await waitFor(() => expect(line()).toHaveTextContent('· 1 card'))
    fake.task(MAST).labelIds = []
    // Any saved change brings the card as Vikunja has it now.
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'Low')
    await screen.findByText('Priority set to Low.')

    await user.click(line()!)
    expect(sheet().getByRole('combobox', { name: 'Label' })).toHaveDisplayValue('Home')
    expect(show()).toHaveTextContent('No card found')
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Label' }), 'Any label')
    await user.type(words(), 'antenna')
    expect(show()).toHaveTextContent('Show 3 cards')
  })

  test('its line opens the Find sheet as it was filled in, to change it or to show all cards', async () => {
    const user = await openCatalogue()
    await user.click(button('Find a card'))
    expect(sheet().queryByRole('button', { name: 'Show all cards' })).not.toBeInTheDocument()
    await user.type(words(), 'antenna')
    expect(within(sheet().getByRole('combobox', { name: 'Label' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['Any label', 'Home', 'Radio'])
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Label' }), 'Radio')
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Priority' }), 'High and above')
    expect(show()).toHaveTextContent('Show 2 cards')
    await user.click(show())
    expect(line()).toHaveTextContent('Found: “antenna”, Radio, High and above · 2 cards')

    await user.click(line()!)
    expect(words()).toHaveValue('antenna')
    expect(sheet().getByRole('combobox', { name: 'Label' })).toHaveDisplayValue('Radio')
    expect(sheet().getByRole('combobox', { name: 'Priority' })).toHaveDisplayValue('High and above')
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Label' }), 'Any label')
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Priority' }), 'Any priority')
    await user.click(show())
    expect(line()).toHaveTextContent('Found: “antenna” · 3 cards')

    await user.click(line()!)
    await user.click(sheet().getByRole('button', { name: 'Show all cards' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(drawers()).toEqual(ALL)
    expect(card()).toHaveFocus()
    await user.click(button('Find a card'))
    expect(words()).toHaveValue('')
  })

  test('without a match, or with nothing filled in, there is nothing to show; Close changes nothing', async () => {
    const user = await withAntennas()
    await user.click(line()!)
    await user.clear(words())
    expect(sheet().getByRole('button', { name: 'Show cards' })).toBeDisabled()
    await user.type(words(), 'zebra{Enter}')
    expect(sheet().getByRole('button', { name: 'No card found' })).toBeDisabled()

    await user.click(sheet().getByRole('button', { name: 'Close' }))
    expect(line()).toHaveTextContent('Found: “antenna” · 3 cards')
  })

  test('a single match found while it is on ends it', async () => {
    const user = await withAntennas()
    await find(user, '#6')
    expect(line()).not.toBeInTheDocument()
    expect(card()).toHaveTextContent(KETTLE)
    expect(drawers()).toEqual(ALL)
  })

  test('waits like the other buttons while a change is saved', async () => {
    const user = await withAntennas()
    fake.delay('PATCH', /^\/tasks\/\d+$/)
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'Low')
    for (const waits of [button('Find a card'), line()!, button('Show all cards')]) expect(waits).toBeDisabled()
    fake.release()
    await waitFor(() => expect(line()).toBeEnabled())
  })
})

describe('changing found cards', () => {
  test('a card that no longer matches stays', async () => {
    const user = await openCatalogue()
    await user.click(button('Find a card'))
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Priority' }), 'High and above')
    await user.click(show())
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'Low')

    expect(await screen.findByText('Priority set to Low.')).toBeInTheDocument()
    expect(fake.task(ANTENNA).priority).toBe(1)
    expect(card()).toHaveTextContent(ANTENNA)
    expect(tabs()).toEqual(['#2', '#3', '#4'])
  })

  test('a refiled card stays found in its new drawer, and the next found card comes forward', async () => {
    const user = await withAntennas()
    await user.click(button('Inbox'))

    expect(await screen.findByText('Refiled to Inbox.')).toBeInTheDocument()
    expect(card()).toHaveTextContent(MAST)
    expect(drawers()).toEqual(['Inbox1 card', 'Open1 card', 'Doing1 card', 'Empty0 cards', 'Done0 cards'])
  })

  test('withdrawn cards leave it; without any left it ends, at the card that lay behind the last one', async () => {
    const user = await withAntennas()
    await user.click(drawer(/^Doing/))
    await user.click(button('Withdraw to “Dropped”'))
    await waitFor(() => expect(line()).toHaveTextContent('· 2 cards'))
    expect(screen.getByText('No card found in this drawer.')).toBeInTheDocument()
    await user.click(drawer(/^Open/))
    await user.click(button('Next card'))
    await user.click(button('Withdraw to “Dropped”'))
    await waitFor(() => expect(line()).toHaveTextContent('· 1 card'))
    expect(card()).toHaveTextContent(ANTENNA)
    fake.task(PLUMBER).bucket_id = fake.task(ANTENNA).bucket_id
    fake.task(PLUMBER).position = -1
    await user.click(button('Withdraw to “Dropped”'))

    await waitFor(() => expect(line()).not.toBeInTheDocument())
    expect(card()).toHaveTextContent(FENCE)
  })
})

describe('what ends a filter', () => {
  test('opening another cabinet; if that fails, the filter is back', async () => {
    const user = await withAntennas()
    fake.fail('GET', /\/buckets\/tasks$/, 500)
    await user.click(button('Garden'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Cabinet “Garden” not opened')
    expect(line()).toHaveTextContent('· 3 cards')
    expect(tabs()).toEqual(['#2', '#4'])

    fake.stopFailing()
    await user.click(button('Garden'))
    expect(await screen.findByText('Mulch around the antenna.', { selector: '.card-title' })).toBeInTheDocument()
    expect(line()).not.toBeInTheDocument()
    await user.click(button('Board'))
    await waitFor(() => expect(drawers()).toEqual(ALL))
  })

  test('looking up a card that isn’t among the found ones, but not one that is', async () => {
    fake.relate(ANTENNA, 'related', COAX)
    fake.relate(COAX, 'related', KETTLE)
    const user = await withAntennas()
    await user.click(within(card()).getByRole('button', { name: `#5: ${COAX}` }))
    expect(card()).toHaveTextContent(COAX)
    expect(line()).toBeInTheDocument()

    await user.click(within(card()).getByRole('button', { name: `#6: ${KETTLE}` }))
    expect(card()).toHaveTextContent(KETTLE)
    expect(line()).not.toBeInTheDocument()
    expect(drawers()).toEqual(ALL)
  })

  test('looking up a card that was moved into this cabinet meanwhile', async () => {
    const mulch = 'Mulch around the antenna.'
    fake.relate(ANTENNA, 'related', mulch)
    const user = await withAntennas()
    Object.assign(fake.task(mulch), { project_id: fake.task(ANTENNA).project_id, bucket_id: fake.task(KETTLE).bucket_id, index: 7 })
    await user.click(within(card()).getByRole('button', { name: `Garden #1: ${mulch}` }))

    await waitFor(() => expect(where()).toBe('Done drawer · Card 2 of 2'))
    expect(card()).toHaveTextContent(mulch)
    expect(line()).not.toBeInTheDocument()
  })

  test('typing a new card', async () => {
    const user = await withAntennas()
    await user.click(button('Type a new card'))
    expect(line()).toBeDisabled()
    expect(button('Show all cards')).toBeDisabled()
    await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Water the ferns.')
    await user.click(button('Save card'))

    await waitFor(() => expect(card()).toHaveTextContent('Water the ferns.'))
    expect(line()).not.toBeInTheDocument()
    expect(drawers()).toEqual(['Inbox2 cards', ...ALL.slice(1)])
  })

  test('typing a new card, even if the drawers can’t be read afterwards', async () => {
    const user = await withAntennas()
    await user.click(button('Next card'))
    await user.click(button('Type a new card'))
    await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Water the ferns.')
    fake.fail('GET', /\/buckets\/tasks$/, 500)
    await user.click(button('Save card'))

    expect(await screen.findByRole('alert')).toHaveTextContent('typed, but the drawers couldn’t be read again')
    expect(line()).not.toBeInTheDocument()
    expect(card()).toHaveTextContent(MAST)
  })
})

describe('reading again', () => {
  /** Pulls the page down, as on the iPhone's home-screen app, and waits until everything is read. */
  async function readAgain() {
    const on = document.querySelector('.drawers')!
    const touch = (y: number) => ({ touches: [{ identifier: 1, clientX: 100, clientY: y }] })
    const reads = () => fake.requests.filter((r) => r.path.endsWith('/projects')).length
    const before = reads()
    fireEvent.touchStart(on, touch(100))
    for (const y of [110, 150, 250, 300]) fireEvent.touchMove(on, touch(y))
    fireEvent.touchEnd(on, { touches: [] })
    await waitFor(() => expect(reads()).toBe(before + 1))
    await waitFor(() => expect(screen.queryByText('Reading the drawers…')).not.toBeInTheDocument())
  }
  async function withAntennasOnPhone() {
    onHomeScreen()
    const user = await openCatalogue()
    await user.click(button('File'))
    await find(user, 'antenna')
    return user
  }

  test('works out the matches afresh; the found card in its place comes on view for one that is gone', async () => {
    await withAntennasOnPhone()
    fake.task(ANTENNA).title = 'Repair the aerial.'
    fake.task(PLUMBER).description = '<p>And ask about the antenna.</p>'
    await readAgain()

    expect(card()).toHaveTextContent(MAST)
    expect(line()).toHaveTextContent('· 3 cards')
    expect(drawers()).toEqual(['Inbox1 card', 'Open1 card', 'Doing1 card', 'Empty0 cards', 'Done0 cards'])
  })

  test('the user stays at a card that is still found, wherever it now lies in the drawer', async () => {
    const user = await withAntennasOnPhone()
    await user.click(button('Next card'))
    expect(card()).toHaveTextContent(MAST)
    fake.task(ANTENNA).title = 'Repair the aerial.'
    fake.task(COAX).bucket_id = fake.task(MAST).bucket_id
    await readAgain()
    expect(tabs()).toEqual(['#4', '#5'])
    expect(card()).toHaveTextContent(MAST)
  })

  /** Only the cards labelled Home: #3 and #4. */
  async function withHome() {
    onHomeScreen()
    const user = await openCatalogue()
    await user.click(button('File'))
    await user.click(button('Find a card'))
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Label' }), 'Home')
    await user.click(show())
    expect(card()).toHaveTextContent(FENCE)
    return { user, home: fake.task(FENCE).labelIds }
  }

  test('the place of a card that no longer matches is counted among the found cards', async () => {
    const { home } = await withHome()
    fake.task(FENCE).labelIds = []
    fake.task(ANTENNA).labelIds = home
    await readAgain()
    expect(tabs()).toEqual(['#2', '#4'])
    expect(card()).toHaveTextContent(ANTENNA)
  })

  test('a label that was renamed has its new name in the line', async () => {
    await withHome()
    fake.labels.find((l) => l.title === 'Home')!.title = 'House'
    await readAgain()
    expect(line()).toHaveTextContent('Found: House · 2 cards')
  })

  test('once the filter has ended, the place of a card that is gone is counted among all cards', async () => {
    const { user } = await withHome()
    await user.click(button('Next card'))
    expect(card()).toHaveTextContent(MAST)
    for (const title of [FENCE, MAST]) fake.task(title).labelIds = []
    fake.task(MAST).bucket_id = fake.task(KETTLE).bucket_id
    fake.task(COAX).bucket_id = fake.task(FENCE).bucket_id
    await readAgain()
    expect(line()).not.toBeInTheDocument()
    expect(tabs()).toEqual(['#2', '#3', '#5'])
    expect(card()).toHaveTextContent(COAX)
  })

  test('keeps the filter with one match left; with none it ends, and the user stays at the card', async () => {
    await withAntennasOnPhone()
    fake.task(ANTENNA).title = 'Repair the aerial.'
    fake.task(COAX).description = ''
    await readAgain()
    expect(line()).toHaveTextContent('· 1 card')
    expect(card()).toHaveTextContent(MAST)

    fake.task(MAST).title = 'Oil the mast.'
    await readAgain()
    expect(line()).not.toBeInTheDocument()
    expect(card()).toHaveTextContent('Oil the mast.')
    expect(where()).toBe('Open drawer · Card 3 of 3')
  })
})

describe('on the iPhone', () => {
  test('the Find sheet takes the File sheet’s place', async () => {
    onPhone()
    const user = await openCatalogue()
    await user.click(button('File'))
    await user.click(button('Find a card'))

    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(words()).toHaveFocus()
    await user.type(words(), '4{Enter}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(card()).toHaveTextContent(MAST)
  })

  test('/ does nothing', async () => {
    onPhone()
    const user = await openCatalogue()
    await user.keyboard('/')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('the / key', () => {
  test('opens the Find sheet, without typing a / into it', async () => {
    const user = await openCatalogue()
    await user.keyboard('/')
    expect(words()).toHaveFocus()
    expect(words()).toHaveValue('')

    await user.keyboard('and/or')
    expect(words()).toHaveValue('and/or')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })

  test('opens it in an empty drawer, from the priority dropdown and from a checklist box too', async () => {
    fake.task(PLUMBER).description = '<ul data-type="taskList"><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>Find the number</p></div></li></ul>'
    const user = await openCatalogue()
    within(card()).getByRole('checkbox').focus()
    await user.keyboard('/')
    expect(words()).toHaveFocus()
    await user.click(sheet().getByRole('button', { name: 'Close' }))
    within(card()).getByRole('combobox', { name: 'Priority' }).focus()
    await user.keyboard('/')
    expect(words()).toHaveFocus()
    await user.click(sheet().getByRole('button', { name: 'Close' }))
    await user.click(drawer(/^Empty/))
    await user.keyboard('/')
    expect(words()).toHaveFocus()
  })

  test('not from a dialog that is open, wherever the focus is', async () => {
    const user = await openCatalogue()
    await user.keyboard('/')
    await user.type(words(), 'antenna')
    sheet().getByRole('button', { name: 'Close' }).focus()
    await user.keyboard('/')
    expect(words()).not.toHaveFocus()
  })

  test('not with Control or Command', async () => {
    const user = await openCatalogue()
    await user.keyboard('{Control>}/{/Control}{Meta>}/{/Meta}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('not while typing a pencil note, nor while a card is in the typewriter', async () => {
    const user = await openCatalogue()
    await user.click(button('Turn'))
    await user.type(await screen.findByRole('textbox', { name: /pencil note/i }), 'and/or')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(button('Type a new card'))
    const cancel = await screen.findByRole('button', { name: 'Cancel' })
    cancel.focus()
    await user.keyboard('/')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('not while a change is saved', async () => {
    const user = await openCatalogue()
    fake.delay('PATCH', /^\/tasks\/\d+$/)
    await user.selectOptions(within(card()).getByRole('combobox', { name: 'Priority' }), 'Low')
    await user.keyboard('/')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fake.release()
    await screen.findByText('Priority set to Low.')
  })
})

describe('motion', () => {
  test('a found card further left in the drawer comes on view as when going back', async () => {
    allowMotion()
    const user = await openCatalogue()
    await find(user, '#4')
    await find(user, '#2')
    expect(document.querySelectorAll('.leaving-right')).toHaveLength(1)
  })

  test('so does one that the filter had hidden', async () => {
    allowMotion()
    const user = await openCatalogue()
    await user.click(button('Find a card'))
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Label' }), 'Home')
    await user.click(show())
    await user.click(button('Find a card'))
    await user.selectOptions(sheet().getByRole('combobox', { name: 'Label' }), 'Any label')
    await user.type(words(), '#2{Enter}')
    expect(document.querySelectorAll('.leaving-right')).toHaveLength(1)
  })

  test('the card of a drawer without found cards keeps saying so while it leaves', async () => {
    allowMotion()
    const user = await withAntennas()
    await user.click(drawer(/^Inbox/))
    await user.click(button('Show all cards'))
    expect(document.querySelector('.leaving .empty-card')).toHaveTextContent('No card found in this drawer.')
  })
})
