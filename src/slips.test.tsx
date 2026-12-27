import { render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { fake } from './test/fakeVikunja'
import { logIn } from './test/logIn'
import { onPhone } from './test/media'

const button = (name: string) => screen.getByRole('button', { name })
/** An open sheet keeps the rest of the page from being seen clearly and read out, so a slip has to be inside it. */
const sheet = () => within(screen.getByRole('dialog'))

beforeEach(() => {
  onPhone()
  fake.clearProjects()
  fake.addProject({ title: 'Board', buckets: [{ title: 'Open', tasks: ['Oil the cutting boards.'] }] })
  fake.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle.'] }] })
})

/** The priority is on its way to Vikunja, and the sheet that this button opens is open. */
async function openSheetWhileSaving(opens: string) {
  fake.delay('PATCH', /^\/tasks\/\d+$/)
  render(<App />)
  const user = await logIn()
  await screen.findByRole('article')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'High')
  await user.click(button(opens))
  return user
}

describe.each([['File sheet', 'File'], ['cabinet sheet', 'Cabinets and log out']])('while the %s is open', (_, opens) => {
  test('the slip of an earlier change is on top of it, and leaves it open', async () => {
    await openSheetWhileSaving(opens)
    fake.release()

    expect(await sheet().findByRole('status')).toHaveTextContent('Priority set to High.')
    expect(screen.getAllByText('Priority set to High.')).toHaveLength(1)
    expect(fake.task('Oil the cutting boards.').priority).toBe(3)
  })

  test('so is an error slip, which stays when the sheet is put away', async () => {
    fake.fail('PATCH', /^\/tasks\/\d+$/, 'network')
    const user = await openSheetWhileSaving(opens)
    fake.release()

    expect(await sheet().findByRole('alert')).toHaveTextContent(/^Priority not changed: /)
    expect(fake.task('Oil the cutting boards.').priority).toBe(0)
    await user.click(sheet().getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/^Priority not changed: /)
  })
})

test('a slip that already shows moves onto the sheet that is opened', async () => {
  render(<App />)
  const user = await logIn()
  await screen.findByRole('article')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'High')
  await screen.findByText('Priority set to High.')
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Priority' })).toBeEnabled())

  await user.click(button('File'))
  expect(sheet().getByRole('status')).toHaveTextContent('Priority set to High.')
})
