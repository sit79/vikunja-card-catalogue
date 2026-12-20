import { describe, expect, test } from 'vitest'
import type { Project, ViewKind } from '../vikunja/types'
import { callNumber, isCabinet, shortForm, stampDate, stampWord, tabTitle, titleCutter, toDrawer } from './mapping'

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
  const view = { default_bucket_id: 1, done_bucket_id: 3 }
  const task = {
    id: 142, index: 12, title: 'Replace the seal.', project_id: 1, bucket_id: 7,
    created: '2026-03-14T12:00:00Z', updated: '2026-09-02T12:00:00Z', done_at: '0001-01-01T00:00:00Z',
    labels: [{ id: 5, title: 'Home', description: '' }],
  }

  test('a bucket becomes a drawer; its tasks become cards with card number, call number and stamp', () => {
    expect(toDrawer({ id: 7, title: 'Open', tasks: [task] }, view, false)).toEqual({
      id: 7,
      name: 'Open',
      cards: [{ id: 142, number: 12, title: 'Replace the seal.', callNumber: 'HOME 12 R63', stamp: { word: 'Shelved', date: '02 SEP 2026' } }],
    })
  })

  test('cards in the withdrawal cabinet are stamped Withdrawn', () => {
    expect(toDrawer({ id: 1, title: 'Dropped', tasks: [task] }, view, true).cards[0].stamp.word).toBe('Withdrawn')
  })

  test('a bucket without tasks becomes an empty drawer', () => {
    expect(toDrawer({ id: 3, title: 'Done', tasks: null }, view, false).cards).toEqual([])
  })
})

const label = (title: string, description = '') => ({ id: 1, title, description })

describe('shortForm', () => {
  test.each([
    ['a "Call number:" line in the description wins', label('Amateurfunk', '<p>Call number: AFU</p>'), 'AFU'],
    ['the set short form is capitalised and cut to 6 letters', label('Gardening', '<p>Notes</p><p>call number: greenhouse</p>'), 'GREENH'],
    ['a label of up to 6 letters is used whole in capitals', label('Career'), 'CAREER'],
    ['punctuation in a set short form is dropped', label('Amateurfunk', '<p>Call number: A-F/U</p>'), 'AFU'],
    ['a short label', label('Home'), 'HOME'],
    ['a longer label keeps its first letter, drops the vowels after it, cut to 6', label('Amateurfunk'), 'AMTRFN'],
    ['a longer label with few consonants', label('Finances'), 'FNNCS'],
    ['a label in CamelCase uses the first letter of each word', label('CoderDojo'), 'CD'],
    ['a label of several words uses the first letter of each word', label('Bathroom repairs'), 'BR'],
    ['a hyphenated label counts as several words', label('Do-it-yourself'), 'DIY'],
    ['umlauts are letters too', label('Küche'), 'KÜCHE'],
    ['an all-capitals label is not CamelCase', label('DIY'), 'DIY'],
    ['a label of several words with up to 6 letters is used whole', label('Hi Fi'), 'HIFI'],
    ['a CamelCase label with up to 6 letters is used whole', label('MyPC'), 'MYPC'],
    ['a label of several words with more than 6 letters uses the first letters', label('Mein Rad'), 'MR'],
  ])('%s', (_name, l, expected) => {
    expect(shortForm(l)).toBe(expected)
  })
})

describe('titleCutter', () => {
  test.each([
    ['the first letter of the title and 10 + (id mod 89)', { id: 142, title: 'Replace the silicone seal.' }, 'R63'],
    ['lower-case titles give a capital', { id: 1, title: 'oil the boards' }, 'O11'],
    ['the id wraps at 89', { id: 89, title: 'Sort cables' }, 'S10'],
    ['a title that starts with a digit uses the digit', { id: 5, title: '3D printer filament' }, '315'],
    ['leading punctuation is skipped', { id: 5, title: '“Quoted” title' }, 'Q15'],
    ['an empty title uses X', { id: 5, title: '' }, 'X15'],
  ])('%s', (_name, task, expected) => {
    expect(titleCutter(task)).toBe(expected)
  })
})

describe('callNumber', () => {
  test('short form of the first label, card number and title cutter', () => {
    expect(callNumber({ id: 142, index: 12, title: 'Sort the drawer.', labels: [label('Amateurfunk', '<p>Call number: AFU</p>'), label('Home')] })).toBe('AFU 12 S63')
  })

  test('a card with no label uses GEN', () => {
    expect(callNumber({ id: 142, index: 12, title: 'Sort the drawer.', labels: null })).toBe('GEN 12 S63')
  })
})

describe('stampWord', () => {
  const view = { default_bucket_id: 1, done_bucket_id: 3 }
  test.each([
    ['the default drawer', { id: 1, title: 'Inbox' }, false, 'Received'],
    ['the done drawer', { id: 3, title: 'Done' }, false, 'Completed'],
    ['a drawer named Open', { id: 7, title: 'Open' }, false, 'Shelved'],
    ['a drawer named Doing', { id: 2, title: 'Doing' }, false, 'On loan'],
    ['drawer names match regardless of case', { id: 2, title: 'doing' }, false, 'On loan'],
    ['any other drawer uses its own name in capitals', { id: 9, title: 'Waiting for parts' }, false, 'WAITING FOR PARTS'],
    ['any drawer of the withdrawal cabinet', { id: 1, title: 'Inbox' }, true, 'Withdrawn'],
  ])('%s → %s', (_name, bucket, inWithdrawalCabinet, expected) => {
    expect(stampWord(bucket, view, inWithdrawalCabinet)).toBe(expected)
  })
})

describe('stampDate', () => {
  const task = { created: '2026-03-14T12:00:00Z', updated: '2026-09-02T12:00:00Z', done_at: '2026-11-30T12:00:00Z' }
  test.each([
    ['Received uses the date received', 'Received', '14 MAR 2026'],
    ['Completed uses the date completed', 'Completed', '30 NOV 2026'],
    ['Shelved uses the date last changed', 'Shelved', '02 SEP 2026'],
    ['Withdrawn uses the date last changed', 'Withdrawn', '02 SEP 2026'],
    ['another drawer uses the date last changed', 'WAITING', '02 SEP 2026'],
  ])('%s', (_name, word, expected) => {
    expect(stampDate(word, task)).toBe(expected)
  })

  test('Completed without a completion date falls back to the date last changed', () => {
    expect(stampDate('Completed', { ...task, done_at: '0001-01-01T00:00:00Z' })).toBe('02 SEP 2026')
  })
})

describe('tabTitle', () => {
  test.each([
    ['a title of up to 22 characters is shown whole', 'Oil the cutting boards', 'Oil the cutting boards'],
    ['a longer title is cut to 20 characters plus an ellipsis', 'Replace the silicone seal around the bathtub.', 'Replace the silicone…'],
  ])('%s', (_name, title, expected) => {
    expect(tabTitle(title)).toBe(expected)
  })
})
