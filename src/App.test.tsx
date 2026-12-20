import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'
import { App } from './App'
import { http } from 'msw'
import { fake, server } from './test/fakeVikunja'

async function logIn(username = 'ada', password = 'correct horse') {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Username'), username)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Log in' }))
  return user
}

describe('logging in', () => {
  test('after logging in, the first cabinet shows its name plate and drawers with card counts', async () => {
    render(<App />)
    await logIn()

    expect(await screen.findByRole('heading', { name: 'Board' })).toBeInTheDocument()
    const drawers = within(screen.getByRole('navigation', { name: 'Drawers' })).getAllByRole('button')
    expect(drawers.map((d) => d.textContent)).toEqual(['Inbox1 card', 'Open3 cards', 'Doing2 cards', 'Done0 cards'])
  })

  test('wrong credentials show a clear message and keep the login card', async () => {
    render(<App />)
    await logIn('ada', 'wrong')

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong username or password.')
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  test('a user with two-factor authentication is asked for the code, then logs in', async () => {
    fake.addUser({ username: 'grace', password: 'hopper', totp: '123456' })
    fake.addProject({ title: 'Grace’s cabinet', owner: 'grace' })
    render(<App />)
    const user = await logIn('grace', 'hopper')

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter the code from your authenticator app.')
    await user.type(screen.getByLabelText('Two-factor code'), '123456')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('heading', { name: 'Grace’s cabinet' })).toBeInTheDocument()
  })

  test('a wrong two-factor code says so', async () => {
    fake.addUser({ username: 'grace', password: 'hopper', totp: '123456' })
    render(<App />)
    const user = await logIn('grace', 'hopper')
    await user.type(await screen.findByLabelText('Two-factor code'), '000000')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('That code didn’t work. Try the current one.')).toBeInTheDocument()
  })
})

describe('the session', () => {
  test('with no session, the app opens on the login card', async () => {
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  test('a reload keeps the user logged in through the refresh token', async () => {
    const first = render(<App />)
    await logIn()
    await screen.findByRole('heading', { name: 'Board' })
    first.unmount()

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Board' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log in' })).not.toBeInTheDocument()
  })

  test('an expired access token is renewed once and the call retried', async () => {
    server.events.on('response:mocked', ({ request }) => {
      if (request.url.endsWith('/login')) fake.expireAccessTokens()
    })
    render(<App />)
    await logIn()

    expect(await screen.findByRole('heading', { name: 'Board' })).toBeInTheDocument()
    expect(fake.requests.filter((r) => r.path.endsWith('/user/token/refresh'))).toHaveLength(2) // startup + one renewal
  })

  test('when the session cannot be renewed, the login card comes back', async () => {
    server.events.on('response:mocked', ({ request }) => {
      if (request.url.endsWith('/login')) {
        fake.expireAccessTokens()
        fake.expireSession()
      }
    })
    render(<App />)
    await logIn()

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  test('logging out returns to the login card, and a reload stays logged out', async () => {
    const first = render(<App />)
    const user = await logIn()
    await screen.findByRole('heading', { name: 'Board' })

    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()

    first.unmount()
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  test('a loading state shows while the catalogue is first read', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    server.use(http.get('*/api/v2/projects', async () => { await gate; return undefined }))
    render(<App />)
    await logIn()

    expect(await screen.findByRole('status')).toHaveTextContent('Opening the catalogue…')
    release()
    expect(await screen.findByRole('heading', { name: 'Board' })).toBeInTheDocument()
  })
})

describe('cabinets', () => {
  test('archived projects and projects without a kanban view are not cabinets', async () => {
    fake.clearProjects()
    fake.addProject({ title: 'Old stuff', archived: true })
    fake.addProject({ title: 'Reading list', kanban: false })
    fake.addProject({ title: 'Workshop', drawers: [{ title: 'Bench', cards: ['Sharpen the chisels.'] }] })
    render(<App />)
    await logIn()

    expect(await screen.findByRole('heading', { name: 'Workshop' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Bench/ })).toHaveTextContent('1 card')
  })

  test('a project shared with the user is a cabinet', async () => {
    fake.clearProjects()
    fake.addUser({ username: 'grace', password: 'hopper' })
    fake.addProject({ title: 'Shared garden', owner: 'grace', sharedWith: ['ada'] })
    render(<App />)
    await logIn()

    expect(await screen.findByRole('heading', { name: 'Shared garden' })).toBeInTheDocument()
  })

  test('a sub-project of a project shared with the user is a cabinet of its own', async () => {
    fake.clearProjects()
    fake.addUser({ username: 'grace', password: 'hopper' })
    const parent = fake.addProject({ title: 'Grace’s lists', owner: 'grace', sharedWith: ['ada'], kanban: false })
    fake.addProject({ title: 'Allotment', owner: 'grace', parent: parent.id })
    render(<App />)
    await logIn()

    expect(await screen.findByRole('heading', { name: 'Allotment' })).toBeInTheDocument()
  })

  test('cabinets are found beyond the first page of projects', async () => {
    fake.clearProjects()
    for (let i = 1; i <= 50; i++) fake.addProject({ title: `List ${i}`, kanban: false })
    fake.addProject({ title: 'Page two cabinet' })
    render(<App />)
    await logIn()

    expect(await screen.findByRole('heading', { name: 'Page two cabinet' })).toBeInTheDocument()
  })

  test('a user without cabinets is told so', async () => {
    fake.clearProjects()
    render(<App />)
    await logIn()

    expect(await screen.findByText(/You have no cabinets yet/)).toBeInTheDocument()
  })
})
