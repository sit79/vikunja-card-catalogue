import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'
import { onPhone } from './test/media'

const LINE = 'Version 1.0.0+3 · abc1234'
const openApp = () => render(<App version="v1.0.0-3-gabc1234" />)

describe('on the desktop', () => {
  test('the version is on the login card, and at the foot of the page after logging in', async () => {
    openApp()
    expect(within(await screen.findByRole('form', { name: 'Card Catalogue' })).getByText(LINE)).toBeInTheDocument()

    await logIn()

    await screen.findByRole('article')
    expect(screen.getByText(LINE)).toBeInTheDocument()
  })

  test('it is there when the cabinet couldn’t be loaded', async () => {
    fake.fail('GET', /^\/projects$/, 'network')
    openApp()
    await logIn()

    await screen.findByText('The catalogue could not be loaded from Vikunja.')
    expect(screen.getByText(LINE)).toBeInTheDocument()
  })

  test('it is there when there are no cabinets', async () => {
    fake.clearProjects()
    openApp()
    await logIn()

    await screen.findByText(/^You have no cabinets yet/)
    expect(screen.getByText(LINE)).toBeInTheDocument()
  })
})

describe('on the iPhone', () => {
  beforeEach(onPhone)

  test('the version is on the login card and in the opened cabinet sheet, not on the main screen or in the File sheet', async () => {
    openApp()
    expect(within(await screen.findByRole('form', { name: 'Card Catalogue' })).getByText(LINE)).toBeInTheDocument()

    const user = await logIn()

    await screen.findByRole('article')
    expect(screen.queryByText(LINE)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'File' }))
    expect(screen.queryByText(LINE)).not.toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Cabinets and log out' }))
    expect(within(screen.getByRole('dialog')).getByText(LINE)).toBeInTheDocument()
  })
})
