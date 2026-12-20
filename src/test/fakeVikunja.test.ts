import { describe, expect, test } from 'vitest'
import { fake } from './fakeVikunja'

const api = (path: string) => new URL('/api/v2' + path, window.location.origin).toString()

describe('the fake Vikunja guards the catalogue’s rules', () => {
  test.each([
    ['a task', '/tasks/1'],
    ['a comment', '/tasks/1/comments/2'],
    ['a label', '/labels/3'],
  ])('deleting %s is a violation', async (_what, path) => {
    const response = await fetch(api(path), { method: 'DELETE' })

    expect(response.ok).toBe(false)
    expect(fake.takeViolations()).toEqual([`DELETE /api/v2${path} (the catalogue never deletes)`])
  })

  test('a write with the Markdown header is a violation', async () => {
    await fetch(api('/tasks/1'), { method: 'PATCH', headers: { 'X-Vikunja-Format': 'markdown' }, body: '{}' })

    expect(fake.takeViolations()).toEqual(['PATCH /api/v2/tasks/1 as Markdown (write HTML only)'])
  })

  test('a write with format=markdown is a violation', async () => {
    await fetch(api('/tasks/1/comments?format=markdown'), { method: 'POST', body: '{}' })

    expect(fake.takeViolations()).toEqual(['POST /api/v2/tasks/1/comments as Markdown (write HTML only)'])
  })

  test('taking a label off a task is not a deletion', async () => {
    await fetch(api('/tasks/1/labels/3'), { method: 'DELETE' }).catch(() => undefined)

    expect(fake.takeViolations()).toEqual([])
  })
})
