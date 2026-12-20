import { describe, expect, test } from 'vitest'
import type { Project, ViewKind } from '../vikunja/types'
import { isCabinet, toDrawer } from './mapping'

function project(overrides: { id?: number; archived?: boolean; kinds?: ViewKind[] | null; parent?: number }): Project {
  const kinds: ViewKind[] | null = overrides.kinds === undefined ? ['list', 'kanban'] : overrides.kinds
  return {
    id: overrides.id ?? 1,
    title: 'P',
    is_archived: overrides.archived ?? false,
    parent_project_id: overrides.parent ?? 0,
    views: kinds === null ? null : kinds.map((k, i) => ({ id: i + 1, project_id: 1, title: k, view_kind: k, default_bucket_id: 0, done_bucket_id: 0 })),
  }
}

describe('isCabinet', () => {
  test.each([
    ['a project with a kanban view', project({}), true],
    ['a sub-project with a kanban view', project({ parent: 7 }), true],
    ['an archived project', project({ archived: true }), false],
    ['a project with only list, gantt and table views', project({ kinds: ['list', 'gantt', 'table'] }), false],
    ['a project whose views were not returned', project({ kinds: null }), false],
    ['a project with only a kanban view', project({ kinds: ['kanban'] }), true],
    ['Vikunja’s Favorites pseudo-project (negative id)', project({ id: -1 }), false],
  ])('%s → %s', (_name, p, expected) => {
    expect(isCabinet(p)).toBe(expected)
  })
})

describe('toDrawer', () => {
  test('a bucket becomes a drawer, its tasks cards numbered by their per-project index', () => {
    const drawer = toDrawer({ id: 7, title: 'Open', tasks: [{ id: 142, index: 12, title: 'Replace the seal.', project_id: 1, bucket_id: 7 }] })

    expect(drawer).toEqual({ id: 7, name: 'Open', cards: [{ id: 142, number: 12, title: 'Replace the seal.' }] })
  })

  test('a bucket without tasks becomes an empty drawer', () => {
    expect(toDrawer({ id: 3, title: 'Done', tasks: null }).cards).toEqual([])
  })
})
