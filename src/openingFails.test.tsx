import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'

type User = Awaited<ReturnType<typeof logIn>>

const DRAWERS = /\/buckets\/tasks/
const nav = (name: string) => within(screen.getByRole('navigation', { name }))
const pickCabinet = (user: User, name: string) =>
  user.click(within(screen.getByRole('group', { name: 'Cabinets' })).getByRole('button', { name }))

let garden: { id: number }
let attic: { id: number }

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      { title: 'Inbox', tasks: ['Fix the balcony lamp.'] },
      { title: 'Open', tasks: ['Replace the silicone seal.', 'Oil the cutting boards.'] },
    ],
  })
  garden = fake.addProject({ title: 'Garden', buckets: [{ title: 'Beds', tasks: ['Mulch the roses.'] }] })
  attic = fake.addProject({ title: 'Attic', buckets: [{ title: 'Boxes', tasks: ['Sort the slides.'] }] })
})

/** Logs in and goes to the second card of the second drawer. */
async function atSecondCardOfOpen() {
  const user = await logIn()
  await screen.findByRole('heading', { name: 'Board' })
  await user.click(nav('Drawers').getByRole('button', { name: /^Open/ }))
  await user.click(screen.getByRole('button', { name: 'Next card' }))
  expect(screen.getByRole('article')).toHaveTextContent('Oil the cutting boards.')
  return user
}

function expectBackAtSecondCardOfOpen() {
  expect(screen.getByRole('heading', { name: 'Board' })).toBeInTheDocument()
  expect(nav('Drawers').getByRole('button', { name: /^Open/ })).toHaveAttribute('aria-current', 'true')
  expect(screen.getByRole('article')).toHaveTextContent('Oil the cutting boards.')
}

describe('when another cabinet can’t be opened', () => {
  test.each([
    ['the network is down', 'network' as const, 'Cabinet “Garden” not opened: Vikunja can’t be reached.'],
    ['without permission', 403, 'Cabinet “Garden” not opened: you don’t have permission to open this cabinet.'],
  ])('%s: an error slip says why, and the card that was on view is still there', async (_, how, says) => {
    render(<App />)
    const user = await atSecondCardOfOpen()
    fake.fail('GET', DRAWERS, how)

    await pickCabinet(user, 'Garden')

    expect(await screen.findByRole('alert')).toHaveTextContent(says)
    expectBackAtSecondCardOfOpen()
  })

  test('it opens once Vikunja answers again', async () => {
    render(<App />)
    const user = await atSecondCardOfOpen()
    fake.fail('GET', DRAWERS, 'network')
    await pickCabinet(user, 'Garden')
    await screen.findByRole('alert')
    fake.stopFailing()

    await pickCabinet(user, 'Garden')

    expect(await screen.findByText('Mulch the roses.', { selector: '.card-title' })).toBeInTheDocument()
  })

  test('nor the one picked while it was opening: back to the last card on view', async () => {
    render(<App />)
    const user = await atSecondCardOfOpen()
    fake.delay('GET', new RegExp(`/projects/${garden.id}/views/\\d+/buckets/tasks`))
    fake.fail('GET', new RegExp(`/projects/${attic.id}/views/\\d+/buckets/tasks`), 'network')

    await pickCabinet(user, 'Garden')
    await pickCabinet(user, 'Attic')

    expect(await screen.findByRole('alert')).toHaveTextContent('Cabinet “Attic” not opened')
    expectBackAtSecondCardOfOpen()
    fake.release()
  })

  test('because the session has ended: the login card comes back', async () => {
    render(<App />)
    const user = await atSecondCardOfOpen()
    fake.expireAccessTokens()
    fake.expireSession()

    await pickCabinet(user, 'Garden')

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })
})

describe('when Vikunja can’t say whether there still is a session', () => {
  const REFRESH = /^\/user\/token\/refresh$/

  test.each([
    ['the network is down', 'network' as const],
    ['the proxy answers for it', 502],
  ])('%s: a reload offers Try again rather than the login card, and needs no password', async (_, how) => {
    const first = render(<App />)
    await logIn()
    await screen.findByRole('heading', { name: 'Board' })
    first.unmount()
    fake.fail('POST', REFRESH, how)
    render(<App />)
    const user = userEvent.setup()

    // Still down: the same page again.
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    const again = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByRole('button', { name: 'Log in' })).not.toBeInTheDocument()
    fake.stopFailing()
    await user.click(again)

    expect(await screen.findByRole('heading', { name: 'Board' })).toBeInTheDocument()
  })

  test('with a card on view: the change fails with a slip, and the card stays', async () => {
    render(<App />)
    const user = await atSecondCardOfOpen()
    fake.expireAccessTokens()
    fake.fail('POST', REFRESH, 502)

    await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'Medium')

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Priority not changed: Vikunja said: /)
    expectBackAtSecondCardOfOpen()
  })
})

describe('when the catalogue can’t be loaded at the start', () => {
  test('Try again reads it again', async () => {
    fake.fail('GET', /^\/projects$/, 'network')
    render(<App />)
    const user = await logIn()
    expect(await screen.findByRole('alert')).toHaveTextContent('The catalogue could not be loaded from Vikunja.')

    // Still down: the same page again.
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('button', { name: 'Try again' })

    fake.stopFailing()
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('heading', { name: 'Board' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument())
  })

  test('if the session has ended meanwhile, Try again leads to the login card', async () => {
    fake.fail('GET', /^\/projects$/, 'network')
    render(<App />)
    const user = await logIn()
    const again = await screen.findByRole('button', { name: 'Try again' })
    fake.stopFailing()
    fake.expireAccessTokens()
    fake.expireSession()

    await user.click(again)

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })
})
