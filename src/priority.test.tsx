import { act, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { fake } from './test/fakeVikunja'
import { card, openCatalogue, tabs } from './test/driver'

const priority = () => within(card()).getByRole('combobox', { name: 'Priority' })

beforeEach(() => {
  fake.clearProjects()
  fake.addProject({
    title: 'Board',
    buckets: [
      {
        title: 'Open',
        tasks: [
          {
            title: 'Rip the remaining CDs to FLAC.',
            priority: 1,
            updated: '2026-08-11T12:00:00Z',
            comments: [{ comment: '<p>jazz shelf done</p>', created: '2026-08-11T12:00:00Z' }],
          },
          'Sort the drawer of old cables.',
        ],
      },
    ],
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('setting the priority', () => {
  test('the dropdown on the front shows the card’s priority and offers all six', async () => {
    await openCatalogue()

    expect(priority()).toHaveDisplayValue('Low')
    expect(within(priority()).getAllByRole('option').map((o) => o.textContent)).toEqual(['Unset', 'Low', 'Medium', 'High', 'Urgent', 'DO NOW'])
  })

  test('choosing a priority saves it to Vikunja, then updates clip, tab and slip', async () => {
    const user = await openCatalogue()

    await user.selectOptions(priority(), 'Urgent')

    expect(await screen.findByText('Priority set to Urgent.')).toBeInTheDocument()
    expect(priority()).toHaveDisplayValue('Urgent')
    expect(within(card()).getByRole('img', { name: 'Signal clip: Urgent' })).toBeInTheDocument()
    expect(within(tabs().getByRole('button', { name: /Rip the remaining/ })).getByRole('img', { name: 'Signal clip: Urgent' })).toBeInTheDocument()
    expect(fake.writes).toEqual([
      { method: 'PATCH', path: `/api/v2/tasks/${fake.task('Rip the remaining CDs to FLAC.').id}`, contentType: 'application/merge-patch+json', body: { priority: 4 } },
    ])
    expect(fake.task('Rip the remaining CDs to FLAC.').priority).toBe(4)
  })

  test('the card is rebuilt from the task Vikunja returns', async () => {
    const user = await openCatalogue()

    await user.selectOptions(priority(), 'DO NOW')
    await screen.findByText('Priority set to DO NOW.')

    // Vikunja moved its "updated" date, so the Shelved stamp shows today; the pencil asterisk stays.
    expect(screen.getByTestId('stamp')).not.toHaveTextContent('11 AUG 2026')
    expect(within(card()).getByText('DO NOW', { selector: '.stamp-do-now' })).toBeInTheDocument()
    expect(within(card()).getByRole('img', { name: 'Has pencil notes' })).toBeInTheDocument()
  })

  test('the card changes only once Vikunja has accepted the change', async () => {
    fake.delay('PATCH', /^\/tasks\/\d+$/)
    const user = await openCatalogue()

    await user.selectOptions(priority(), 'High')

    expect(priority()).toHaveDisplayValue('Low')
    expect(priority()).toBeDisabled()
    expect(within(card()).queryByRole('img', { name: /Signal clip/ })).not.toBeInTheDocument()

    fake.release()
    expect(await screen.findByText('Priority set to High.')).toBeInTheDocument()
    expect(priority()).toHaveDisplayValue('High')
    expect(priority()).toBeEnabled()
  })

  test('the confirmation slip shows for 2.8 seconds', async () => {
    const user = await openCatalogue()
    vi.useFakeTimers({ shouldAdvanceTime: true })

    await user.selectOptions(priority(), 'Medium')
    await screen.findByText('Priority set to Medium.')

    act(() => { vi.advanceTimersByTime(2700) })
    expect(screen.getByText('Priority set to Medium.')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(200) })
    expect(screen.queryByText('Priority set to Medium.')).not.toBeInTheDocument()
  })

  test('a slip that takes the place of another shows for its own 2.8 seconds', async () => {
    const user = await openCatalogue()
    vi.useFakeTimers({ shouldAdvanceTime: true })

    await user.selectOptions(priority(), 'Medium')
    await screen.findByText('Priority set to Medium.')
    act(() => { vi.advanceTimersByTime(2000) })
    await user.selectOptions(priority(), 'High')
    await screen.findByText('Priority set to High.')

    act(() => { vi.advanceTimersByTime(1500) })
    expect(screen.getByText('Priority set to High.')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(1400) })
    expect(screen.queryByText('Priority set to High.')).not.toBeInTheDocument()
  })

  test('choosing a priority keeps the card on view (turning comes later; that ticket extends this test)', async () => {
    const user = await openCatalogue()

    await user.click(priority())
    await user.selectOptions(priority(), 'High')
    await screen.findByText('Priority set to High.')

    expect(card()).toHaveAccessibleName(/^Card #1$/)
    expect(screen.getByTestId('where')).toHaveTextContent('Card 1 of 2')
  })
})

describe('when Vikunja refuses', () => {
  test('without permission an error slip shows and the card stays as Vikunja has it', async () => {
    fake.fail('PATCH', /^\/tasks\/\d+$/, 403)
    const user = await openCatalogue()

    await user.selectOptions(priority(), 'Urgent')

    expect(await screen.findByRole('alert')).toHaveTextContent('Priority not changed: you don’t have permission to change this card.')
    expect(priority()).toHaveDisplayValue('Low')
    expect(within(card()).queryByRole('img', { name: /Signal clip/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Priority set to Urgent.')).not.toBeInTheDocument()
    expect(fake.task('Rip the remaining CDs to FLAC.').priority).toBe(1)
  })

  test('when the network is down an error slip shows and the card is unchanged', async () => {
    fake.fail('PATCH', /^\/tasks\/\d+$/, 'network')
    const user = await openCatalogue()

    await user.selectOptions(priority(), 'DO NOW')

    expect(await screen.findByRole('alert')).toHaveTextContent('Priority not changed: Vikunja can’t be reached.')
    expect(priority()).toHaveDisplayValue('Low')
    expect(within(card()).queryByText('DO NOW', { selector: '.stamp-do-now' })).not.toBeInTheDocument()
    expect(priority()).toBeEnabled()
  })
})
