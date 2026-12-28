import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../App'
import type { WithdrawalCabinetSetting } from '../catalogue/store'

// How the tests open the catalogue and find what is in it, in the glossary's words.
// `scripts/look.mjs` goes through the real app without it, and has lookups of its own.

const DRAWERS = ['navigation', { name: 'Drawers' }] as const

/** Opens the app, logs in and waits until the catalogue is read. A test of what happens before that, or of a reload, renders the app itself. */
export async function openCatalogue({ withdrawalCabinet }: { withdrawalCabinet?: WithdrawalCabinetSetting } = {}) {
  render(<App withdrawalCabinet={withdrawalCabinet} />)
  const user = await logIn()
  await catalogueRead()
  return user
}

/** Logs in through the login card, as the fake's default user unless told otherwise. Doesn't wait for what comes next. */
export async function logIn(username = 'ada', password = 'correct horse') {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Username'), username)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Log in' }))
  return user
}

/** Waits for the first cabinet's drawers. Its name wouldn't do: the login card has a heading of the same level. */
export const catalogueRead = () => screen.findByRole(...DRAWERS)

/** The card on view: its front, its back or the typewriter. */
export const card = () => screen.getByRole('article')

/** Waits for a card to come on view, if a name is given for the one called that. */
export const findCard = (name?: string | RegExp) => screen.findByRole('article', { name })

/** The drawers of the open cabinet, to look in. */
export const drawers = () => within(screen.getByRole(...DRAWERS))

/** One drawer, by how its name starts: the number of cards follows it. */
export const drawer = (name: string) => drawers().getByRole('button', { name: new RegExp(`^${name}`) })

/** The card tabs of the open drawer, to look in. */
export const tabs = () => within(screen.getByRole('navigation', { name: 'Cards in this drawer' }))
