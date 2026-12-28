import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'

const logOut = (user: Awaited<ReturnType<typeof logIn>>) => user.click(screen.getByRole('button', { name: 'Log out' }))
const loginCard = () => screen.findByRole('button', { name: 'Log in' })

describe('when Vikunja can’t end the session', () => {
  test.each([
    ['the network is down', 'network' as const, 'Not logged out: Vikunja can’t be reached. You are still logged in.'],
    ['it isn’t allowed', 403, 'Not logged out: Vikunja said: failed by the fake Vikunja (403). You are still logged in.'],
    ['the server fails', 500, /^Not logged out: Vikunja said: .*You are still logged in\.$/],
  ])('%s: the catalogue stays open and says so; Log out works once Vikunja answers', async (_, how, says) => {
    const first = render(<App />)
    const user = await logIn()
    await screen.findByRole('heading', { name: 'Board' })
    fake.fail('POST', /^\/logout$/, how)

    await logOut(user)

    expect(await screen.findByRole('alert')).toHaveTextContent(says)
    expect(screen.getByRole('heading', { name: 'Board' })).toBeInTheDocument()

    fake.stopFailing()
    await logOut(user)
    await loginCard()
    first.unmount()
    render(<App />)
    expect(await loginCard()).toBeInTheDocument()
  })

  test('it says so too when the catalogue couldn’t be loaded', async () => {
    fake.fail('GET', /^\/projects$/, 'network')
    fake.fail('POST', /^\/logout$/, 'network')
    render(<App />)
    const user = await logIn()
    await screen.findByText('The catalogue could not be loaded from Vikunja.')

    await logOut(user)

    expect(await screen.findByText(/^Not logged out: Vikunja can’t be reached\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log in' })).not.toBeInTheDocument()
  })
})

test('if the session had already ended, Log out leads to the login card', async () => {
  render(<App />)
  const user = await logIn()
  await screen.findByRole('heading', { name: 'Board' })
  fake.expireAccessTokens()
  fake.expireSession()

  await logOut(user)

  expect(await loginCard()).toBeInTheDocument()
})

test('a change that is refused only after logging out and in again leaves the new session alone', async () => {
  render(<App />)
  const user = await logIn()
  await screen.findByRole('article')
  const isChange = (r: { method: string }) => r.method === 'PATCH'
  fake.delay('PATCH', /^\/tasks\/\d+$/)
  await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'High')
  await waitFor(() => expect(fake.requests.filter(isChange)).toHaveLength(1))
  await logOut(user)
  await loginCard()
  await logIn()
  await screen.findByRole('article')

  fake.fail('PATCH', /^\/tasks\/\d+$/, 401)
  fake.release()

  // Refused with 401, the client renews its token and tries once more; refused again, it takes the session for ended.
  await waitFor(() => expect(fake.requests.filter(isChange)).toHaveLength(2))
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
  expect(screen.getByRole('article')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Priority' })).toHaveDisplayValue('Unset')
  expect(fake.task('Find a replacement for the broken balcony lamp.').priority).toBe(0)
})
