import { describe, expect, test } from 'vitest'
import type { Project, ViewKind } from '../vikunja/types'
import { callNumber, imprint, isCabinet, priorityInfo, shortForm, stampDate, stampWord, seeAlso, tabTitle, titleCutter, titleParts, toDrawer, fileTargets, cardAfterRefile, withdrawalCabinetFor, dateStamps, isLongPencilNote, continuationCards, toPencilNote, retypedFields, wouldOverwrite, holdsFields, labelChange, labelSuggestions, linkAddress, versionLine, finder, startOfFind, foundLine, priorityAndAbove, labelsOn } from './mapping'
import { ChangedMeanwhileError, failureReason, NoSuchLabelError, trying, type Attempt } from './failures'
import { SessionEndedError, VikunjaError } from '../vikunja/client'
import type { Card, Drawer, FindQuery } from './types'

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
  const cabinet = { id: 1, name: 'Board', view: { default_bucket_id: 1, done_bucket_id: 3 } }
  const task = {
    id: 142, index: 12, title: 'Replace the seal.', project_id: 1, bucket_id: 7,
    created: '2026-03-14T12:00:00Z', updated: '2026-09-02T12:00:00Z', done: false, done_at: '0001-01-01T00:00:00Z',
    labels: [{ id: 5, title: 'Home', description: '' }],
    description: '<p>Old seal is greying.</p>', priority: 3,
    comments: [{ id: 1, comment: '<p>wait for the sale</p>', created: '2026-09-02T12:00:00Z', author: { id: 1, username: 'ada', name: '' } }],
  }

  test('a bucket becomes a drawer; its tasks become cards with everything the front shows', () => {
    expect(toDrawer({ id: 7, title: 'Open', tasks: [{ ...task, related_tasks: { related: [{ id: 150, index: 14, title: 'Buy silicone.', project_id: 1 }] } }] }, cabinet, [{ id: 1, name: 'Board' }], null)).toEqual({
      id: 7,
      name: 'Open',
      cards: [{
        id: 142, number: 12, title: 'Replace the seal.', callNumber: 'HOME 12 R63', stamp: { word: 'Shelved', date: '02 SEP 2026' },
        dateStamps: [{ label: 'Received', date: '14 MAR 2026' }, { label: 'Last changed', date: '02 SEP 2026' }],
        imprint: 'Board › Open, 2026.', description: '<p>Old seal is greying.</p>', seeAlso: [{ id: 150, cabinetId: 1, title: 'Buy silicone.', printed: '#14', name: '#14' }], labels: [{ id: 5, name: 'Home' }],
        hasPencilNotes: true, priority: { value: 3, name: 'High', clip: '#d9822b', doNow: false }, withdrawn: false,
      }],
    })
  })

  test('cards in the withdrawal cabinet are stamped Withdrawn', () => {
    const card = toDrawer({ id: 1, title: 'Dropped', tasks: [task] }, cabinet, [], cabinet.id).cards[0]
    expect(card.stamp.word).toBe('Withdrawn')
    expect(card.withdrawn).toBe(true)
  })

  test.each([
    ['no comments returned', null, false],
    ['an empty list', [], false],
    ['a comment', task.comments, true],
    ['only a crossed-out one', [{ ...task.comments[0], comment: '<s><p>wait for the sale</p></s>' }], true],
    ['only an image', [{ ...task.comments[0], comment: '<p><img src="x"></p>' }], true],
  ])('whether a card has pencil notes: %s → %s', (_name, comments, expected) => {
    expect(toDrawer({ id: 7, title: 'Open', tasks: [{ ...task, comments }] }, cabinet, [], null).cards[0].hasPencilNotes).toBe(expected)
  })

  test('a bucket without tasks becomes an empty drawer', () => {
    expect(toDrawer({ id: 3, title: 'Done', tasks: null }, cabinet, [], null).cards).toEqual([])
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
    ['a keycap emoji at the start is skipped', { id: 5, title: '1️⃣ Sort cables' }, 'S15'],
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

describe('titleParts', () => {
  test.each([
    ['an emoji and the space after it', '🏠 Hang the mirror', '🏠 ', 'Hang the mirror'],
    ['an emoji with a variation mark', '🖥️ Mend the fan', '🖥️ ', 'Mend the fan'],
    ['the same emoji without the mark', '🖥 Mend the fan', '🖥 ', 'Mend the fan'],
    ['an older symbol shown as an emoji', '✂️ Cut the hedge', '✂️ ', 'Cut the hedge'],
    ['no space after the emoji', '🌱Repot', '🌱', 'Repot'],
    ['several emoji', '🏠🌱 🧭 Repot', '🏠🌱 🧭 ', 'Repot'],
    ['joined emoji', '👩‍💻 Code', '👩‍💻 ', 'Code'],
    ['joined emoji with a variation mark', '❤️‍🔥 Glow', '❤️‍🔥 ', 'Glow'],
    ['a skin tone', '✌🏽 Wave', '✌🏽 ', 'Wave'],
    ['a flag', '🇩🇪 Vote', '🇩🇪 ', 'Vote'],
    ['a flag of a region', '🏴󠁧󠁢󠁳󠁣󠁴󠁿 Hike', '🏴󠁧󠁢󠁳󠁣󠁴󠁿 ', 'Hike'],
    ['a keycap', '1️⃣ Begin', '1️⃣ ', 'Begin'],
    ['an emoji further on stays', 'Buy a 🎁 for Ben', '', 'Buy a 🎁 for Ben'],
    ['a digit at the start stays', '3D-print a hook', '', '3D-print a hook'],
    ['a number sign at the start stays', '#1 priority', '', '#1 priority'],
    ['a symbol shown as text stays', '© notice', '', '© notice'],
    ['only emoji', '🏠 🌱', '', '🏠 🌱'],
    ['an empty title', '', '', ''],
  ])('%s', (_name, title, emoji, words) => {
    expect(titleParts(title)).toEqual({ emoji, words })
  })
})

describe('tabTitle', () => {
  test.each([
    ['a title of up to 22 characters is shown whole', 'Oil the cutting boards', 'Oil the cutting boards'],
    ['a longer title is cut to 20 characters plus an ellipsis', 'Replace the silicone seal around the bathtub.', 'Replace the silicone…'],
    ['the emoji at the start is hidden before the title is cut', '🏠 Oil the cutting boards', 'Oil the cutting boards'],
  ])('%s', (_name, title, expected) => {
    expect(tabTitle(title)).toBe(expected)
  })
})

describe('imprint', () => {
  test.each([
    ['cabinet › drawer and the year received', '<p>Plain text.</p>', 'Board › Open, 2026.'],
    ['with checklist progress when there is a checklist', '<ul data-type="taskList"><li data-type="taskItem" data-checked="true">a</li><li data-type="taskItem">b</li><li data-type="taskItem">c</li></ul>', 'Board › Open, 2026. Checklist 1/3.'],
  ])('%s', (_name, description, expected) => {
    expect(imprint('Board', 'Open', '2026-03-14T12:00:00Z', description)).toBe(expected)
  })
})

describe('seeAlso', () => {
  const BOARD = 1, DROPPED = 2, GARDEN = 3, ARCHIVED = 9
  const cabinets = [{ id: BOARD, name: 'Board' }, { id: GARDEN, name: 'Garden' }, { id: DROPPED, name: 'Dropped' }]
  const related = (index: number, project_id = BOARD) => ({ id: project_id * 1000 + index, index, title: 'Buy silicone.', project_id })
  const printed = (project_id: number, related_tasks: Parameters<typeof seeAlso>[0]['related_tasks'], withdrawalCabinetId: number | null = DROPPED) =>
    seeAlso({ project_id, related_tasks }, cabinets, withdrawalCabinetId).map((c) => c.printed)

  test.each([
    ['related tasks not returned', undefined, []],
    ['no related cards', {}, []],
    ['one related card', { related: [related(14)] }, ['#14']],
    ['every kind of Vikunja relation reads the same, lowest number first', { related: [related(22)], blocked: [related(9)], blocking: [related(14)] }, ['#9', '#14', '#22']],
    ['a card related in two ways is named once', { related: [related(14)], blocking: [related(14)] }, ['#14']],
    ['all of many are named', { related: [31, 14, 22, 40, 41, 42].map((n) => related(n)) }, ['#14', '#22', '#31', '#40', '#41', '#42']],
    ['cards in other cabinets are named with them, after its own; a withdrawn one has a dagger', { related: [related(3, DROPPED), related(5, GARDEN), related(14)] }, ['#14', 'Garden #5', '#3†']],
    ['a related task outside every cabinet is left out', { related: [related(7, ARCHIVED), related(14)] }, ['#14']],
  ])('%s', (_name, related_tasks, expected) => {
    expect(printed(BOARD, related_tasks)).toEqual(expected)
  })

  test('a withdrawn card has the dagger on a withdrawn card too', () => {
    expect(printed(DROPPED, { related: [related(12), related(3, DROPPED)] })).toEqual(['#3†', 'Board #12'])
  })

  test('without a withdrawal cabinet nothing is withdrawn', () => {
    expect(printed(BOARD, { related: [related(3, DROPPED)] }, null)).toEqual(['Dropped #3'])
  })

  test('each says where the card is and, for a withdrawn one, names its cabinet in full', () => {
    expect(seeAlso({ project_id: BOARD, related_tasks: { related: [related(3, DROPPED)] } }, cabinets, DROPPED)).toEqual([
      { id: 2003, cabinetId: DROPPED, title: 'Buy silicone.', printed: '#3†', name: 'Dropped #3' },
    ])
  })
})

describe('priorityInfo', () => {
  test.each([
    [0, 0, 'Unset', null, false],
    [1, 1, 'Low', null, false],
    [2, 2, 'Medium', null, false],
    [3, 3, 'High', '#d9822b', false],
    [4, 4, 'Urgent', '#c0392b', false],
    [5, 5, 'DO NOW', '#c0392b', true],
    [-1, 0, 'Unset', null, false],
    [6, 0, 'Unset', null, false],
    [2.5, 0, 'Unset', null, false],
    [Number.NaN, 0, 'Unset', null, false],
  ])('%s → %s %s', (n, value, name, clip, doNow) => {
    expect(priorityInfo(n)).toEqual({ value, name, clip, doNow })
  })
})

describe('failureReason', () => {
  /** The error of a call that was trying to do this. */
  const refused = (attempt: Attempt, error: unknown) => trying(attempt, Promise.reject(error)).catch((e: unknown) => e)

  test.each([
    ['the network is down', new TypeError('Failed to fetch'), 'Vikunja can’t be reached'],
    ['the card was changed elsewhere', new ChangedMeanwhileError('card'), 'the card was changed in Vikunja meanwhile; copy your text and reload the page'],
    ['the pencil note was changed elsewhere', new ChangedMeanwhileError('pencil note'), 'the pencil note was changed in Vikunja meanwhile; copy your text and reload the page'],
    ['a name typed that is no label', new NoSuchLabelError('Gardn'), 'there is no label “Gardn”; pick “New label: Gardn” to add it, or empty the field'],
    ['a refused call that doesn’t say what it was trying', new VikunjaError(403, 0, 'Forbidden'), 'Vikunja said: Forbidden'],
    ['anything else', new Error('boom'), 'something went wrong'],
  ])('%s', (_name, error, expected) => {
    expect(failureReason(error)).toBe(expected)
  })

  test.each<[Attempt, number, string]>([
    ['open this card', 403, 'you don’t have permission to open this card'],
    ['open this card', 404, 'Vikunja no longer has this card'],
    ['change this card', 403, 'you don’t have permission to change this card'],
    ['change this card', 404, 'Vikunja no longer has this card'],
    ['open this pencil note', 403, 'you don’t have permission to open this pencil note'],
    ['open this pencil note', 404, 'Vikunja no longer has this pencil note'],
    ['change this pencil note', 403, 'you don’t have permission to change this pencil note'],
    ['change this pencil note', 404, 'Vikunja no longer has this pencil note'],
    ['open this cabinet', 403, 'you don’t have permission to open this cabinet'],
    ['open this cabinet', 404, 'Vikunja no longer has this cabinet'],
    ['change this cabinet', 403, 'you don’t have permission to change this cabinet'],
    ['change this cabinet', 404, 'Vikunja no longer has this cabinet'],
    ['look up this card', 403, 'you don’t have permission to look up this card'],
    ['look up this card', 404, 'Vikunja no longer has this card'],
    ['read the labels', 403, 'you don’t have permission to read the labels'],
    ['read the labels', 404, 'Vikunja said: its own words'],
    ['add a label', 403, 'you don’t have permission to add a label'],
    ['add a label', 404, 'Vikunja said: its own words'],
    ['change this card', 412, 'the drawer is full'],
    ['change this card', 400, 'Vikunja said: its own words'],
  ])('trying to %s, refused with %i', async (attempt, status, expected) => {
    expect(failureReason(await refused(attempt, new VikunjaError(status, 0, 'its own words')))).toBe(expected)
  })

  test('the label is gone, not the card it was to be put on', async () => {
    expect(failureReason(await refused('change this card', new VikunjaError(404, 8002, 'The label does not exist.')))).toBe('Vikunja no longer has this label')
  })

  test('a failure that is no refusal, such as an ended session, stays what it is', async () => {
    const ended = new SessionEndedError()
    expect(await refused('open this card', ended)).toBe(ended)
  })
})

describe('fileTargets', () => {
  const drawer = (id: number, name: string) => ({ id, name })
  const board = { id: 1, name: 'Board', drawers: [drawer(1, 'Inbox'), drawer(7, 'Open'), drawer(2, 'Doing'), drawer(3, 'Done')] }
  const garden = { id: 5, name: 'Garden', drawers: [drawer(20, 'Beds'), drawer(21, 'Shed')] }
  const dropped = { id: 2, name: 'Dropped', drawers: [drawer(11, 'Dropped ideas')] }
  const target = (cabinetId: number, drawerId: number, name: string, here = false) => ({ cabinetId, drawerId, name, here })
  const boardRefile = (here: number | null) => ({
    cabinetId: 1, cabinetName: 'Board', verb: 'Refile',
    targets: [target(1, 1, 'Inbox', here === 1), target(1, 7, 'Open', here === 7), target(1, 2, 'Doing', here === 2), target(1, 3, 'Done', here === 3)],
  })
  const gardenAs = (verb: string) => ({ cabinetId: 5, cabinetName: 'Garden', verb, targets: [target(5, 20, 'Beds'), target(5, 21, 'Shed')] })

  test.each([
    [
      'one cabinet and no withdrawal cabinet: its drawers in order, the current one here, no Withdraw',
      { cabinetId: 1, drawerId: 7 }, [board], null,
      { groups: [boardRefile(7)], withdrawTo: null },
    ],
    [
      'the current cabinet first, then the other cabinets; the withdrawal cabinet only as Withdraw',
      { cabinetId: 1, drawerId: 7 }, [board, dropped, garden], 2,
      { groups: [boardRefile(7), gardenAs('Refile')], withdrawTo: { cabinetId: 2, name: 'Dropped' } },
    ],
    [
      'the current cabinet comes first even when it isn’t the first cabinet',
      { cabinetId: 5, drawerId: 21 }, [board, dropped, garden], 2,
      {
        groups: [{ cabinetId: 5, cabinetName: 'Garden', verb: 'Refile', targets: [target(5, 20, 'Beds'), target(5, 21, 'Shed', true)] }, boardRefile(null)],
        withdrawTo: { cabinetId: 2, name: 'Dropped' },
      },
    ],
    [
      'a withdrawn card: Restore to the drawers of all other cabinets, nothing here, no Withdraw',
      { cabinetId: 2, drawerId: 11 }, [board, dropped, garden], 2,
      { groups: [{ ...boardRefile(null), verb: 'Restore' }, gardenAs('Restore')], withdrawTo: null },
    ],
    [
      'another cabinet whose drawers aren’t known is left out',
      { cabinetId: 1, drawerId: 7 }, [board, { ...garden, drawers: [] }], null,
      { groups: [boardRefile(7)], withdrawTo: null },
    ],
    [
      'a withdrawal cabinet that isn’t one of the cabinets is no withdrawal cabinet',
      { cabinetId: 1, drawerId: 1 }, [board, garden], 2,
      { groups: [boardRefile(1), gardenAs('Refile')], withdrawTo: null },
    ],
  ])('%s', (_, where, cabinets, withdrawalCabinetId, expected) => {
    expect(fileTargets(where, cabinets, withdrawalCabinetId)).toEqual(expected)
  })
})

describe('withdrawalCabinetFor', () => {
  test.each([
    ['the user’s entry', { withdrawalCabinets: { ada: 2 } }, 'ada', 2],
    ['another user’s entry only', { withdrawalCabinets: { grace: 2 } }, 'ada', null],
    ['no withdrawal cabinets at all', {}, 'ada', null],
    ['no configuration', null, 'ada', null],
    ['configuration that isn’t an object', 'ada: 2', 'ada', null],
    ['a project id given as text', { withdrawalCabinets: { ada: '2' } }, 'ada', null],
    ['a project id that isn’t a whole positive number', { withdrawalCabinets: { ada: 2.5 } }, 'ada', null],
    ['project id 0', { withdrawalCabinets: { ada: 0 } }, 'ada', null],
    ['a list in place of the mapping', { withdrawalCabinets: [2] }, '0', null],
    ['a name that only exists on every object', { withdrawalCabinets: {} }, 'constructor', null],
  ])('%s', (_, config, username, expected) => {
    expect(withdrawalCabinetFor(config, username)).toBe(expected)
  })
})

describe('cardAfterRefile', () => {
  const cards = (...ids: number[]) => ids.map((id) => ({ id }))
  test.each([
    ['the card after it comes forward', cards(10, 11, 12), 11, 12],
    ['the first card: the second comes forward', cards(10, 11, 12), 10, 11],
    ['the last card: the one before it comes forward', cards(10, 11, 12), 12, 11],
    ['the only card: the drawer is empty', cards(10), 10, null],
  ])('%s', (_name, drawerCards, refiled, expected) => {
    expect(cardAfterRefile(drawerCards, refiled)).toBe(expected)
  })
})

describe('dateStamps', () => {
  const task = { created: '2026-03-14T12:00:00Z', updated: '2026-09-02T12:00:00Z', done: false, done_at: '0001-01-01T00:00:00Z' }
  test.each([
    ['no completed for a card that isn’t done, even with a done_at', { ...task, done_at: '2026-11-30T12:00:00Z' }, [
      { label: 'Received', date: '14 MAR 2026' },
      { label: 'Last changed', date: '02 SEP 2026' },
    ]],
    ['received and last changed, no completed while done_at is unset', task, [
      { label: 'Received', date: '14 MAR 2026' },
      { label: 'Last changed', date: '02 SEP 2026' },
    ]],
    ['completed too, once the card is done', { ...task, done: true, done_at: '2026-11-30T12:00:00Z' }, [
      { label: 'Received', date: '14 MAR 2026' },
      { label: 'Last changed', date: '02 SEP 2026' },
      { label: 'Completed', date: '30 NOV 2026' },
    ]],
  ])('%s', (_, t, expected) => {
    expect(dateStamps(t)).toEqual(expected)
  })
})

describe('isLongPencilNote', () => {
  const words = (n: number) => Array.from({ length: n }, () => 'abcd').join(' ')
  test.each([
    ['one short line', '<p>check the photos folder twice</p>', false],
    ['four short paragraphs fill four lines', '<p>one</p><p>two</p><p>three</p><p>four</p>', false],
    ['five short paragraphs are long', '<p>one</p><p>two</p><p>three</p><p>four</p><p>five</p>', true],
    ['160 characters wrap to four lines', `<p>${words(32)}</p>`, false],
    ['200 characters wrap to five lines', `<p>${words(40)}</p>`, true],
    ['line breaks count as lines', '<p>a<br>b<br>c<br>d<br>e</p>', true],
    ['an empty note', '', false],
  ])('%s', (_, html, expected) => {
    expect(isLongPencilNote(html)).toBe(expected)
  })
})

describe('continuationCards', () => {
  const note = (id: number, html = '<p>short</p>') => ({ id, html, created: `2026-01-${String(id).padStart(2, '0')}T12:00:00Z` })
  const long = (id: number) => note(id, '<p>1</p><p>2</p><p>3</p><p>4</p><p>5</p><p>6</p>')
  const ids = (pages: { id: number }[][]) => pages.map((p) => p.map((n) => n.id))
  test.each([
    ['no pencil notes: the back alone, empty', [], [[]]],
    ['a few short pencil notes fit on the back, newest first', [note(1), note(2), note(3)], [[3, 2, 1]]],
    ['the back holds four short pencil notes, the next go on a continuation card', [1, 2, 3, 4, 5].map((i) => note(i)), [[5, 4, 3, 2], [1]]],
    ['a continuation card holds seven short pencil notes', Array.from({ length: 12 }, (_, i) => note(i + 1)), [[12, 11, 10, 9], [8, 7, 6, 5, 4, 3, 2], [1]]],
    ['a long pencil note counts as collapsed: one on the back with a short one, then more', [note(1), long(2), note(3), long(4)], [[4, 3], [2, 1]]],
    ['the order comes from the dates, not the order Vikunja sent', [note(3), note(1), note(2)], [[3, 2, 1]]],
  ])('%s', (_, notes, expected) => {
    expect(ids(continuationCards(notes))).toEqual(expected)
  })
})

describe('toPencilNote', () => {
  const comment = (name: string) => ({ id: 7, comment: '<p>hi</p>', created: '2026-06-01T12:00:00Z', author: { id: 3, username: 'bot-claude', name } })
  test.each([
    ['signed with the author’s display name', comment('Claude'), 1, 'Claude', false],
    ['signed with the username when there is no display name', comment(''), 1, 'bot-claude', false],
    ['the user’s own', comment(''), 3, 'bot-claude', true],
  ])('%s', (_, c, userId, author, own) => {
    expect(toPencilNote(c, userId)).toEqual({ id: 7, html: '<p>hi</p>', created: '2026-06-01T12:00:00Z', author, own })
  })
})

describe('retypedFields', () => {
  const card = { title: 'Oil the boards.', description: '<p>Twice.</p>' }
  test.each([
    ['nothing typed', { title: 'Oil the boards.', description: null }, {}],
    ['a new title', { title: 'Wax the boards.', description: null }, { title: 'Wax the boards.' }],
    ['spaces around the title', { title: '  Wax the boards. ', description: null }, { title: 'Wax the boards.' }],
    ['only spaces added', { title: 'Oil the boards.  ', description: null }, {}],
    ['a new description', { title: 'Oil the boards.', description: '<p>Once.</p>' }, { description: '<p>Once.</p>' }],
    ['the same description', { title: 'Oil the boards.', description: '<p>Twice.</p>' }, {}],
    ['a cleared description', { title: 'Oil the boards.', description: '<p></p>' }, { description: '<p></p>' }],
    ['both', { title: 'Wax.', description: '<p>Once.</p>' }, { title: 'Wax.', description: '<p>Once.</p>' }],
  ])('%s', (_name, typed, expected) => {
    expect(retypedFields({ opened: card, ...typed })).toEqual(expected)
  })
})

describe('retypedFields for a title with an emoji', () => {
  const card = { title: '🖥️ Mend the fan', description: '' }
  test.each([
    ['nothing typed', 'Mend the fan', {}],
    ['only spaces added', ' Mend the fan ', {}],
    ['new words keep the emoji', 'Replace the fan', { title: '🖥️ Replace the fan' }],
    ['another emoji replaces it', '🌱 Mend the fan', { title: '🌱 Mend the fan' }],
    ['the same emoji typed again', '🖥️ Mend the fan', {}],
    ['only an emoji typed', '🌱', { title: '🌱' }],
  ])('%s', (_name, title, expected) => {
    expect(retypedFields({ opened: card, title, description: null })).toEqual(expected)
  })

  test('words typed over a title of only emoji, which was not hidden, replace it', () => {
    expect(retypedFields({ opened: { title: '🏠', description: '' }, title: 'Sweep', description: null })).toEqual({ title: 'Sweep' })
  })
})

describe('wouldOverwrite', () => {
  test.each([
    ['a field not retyped', undefined, 'A', 'B', false],
    ['nothing changed in Vikunja', 'C', 'A', 'A', false],
    ['changed in Vikunja to something else', 'C', 'A', 'B', true],
    ['Vikunja already holds what was typed', 'C', 'A', 'C', false],
  ])('%s', (_name, typed, opened, now, expected) => {
    expect(wouldOverwrite(typed, opened, now)).toBe(expected)
  })
})

describe('holdsFields', () => {
  const task = { title: 'Wax.', description: '<p>Once.</p>' }
  test.each([
    ['the same title', { title: 'Wax.' }, true],
    ['another title', { title: 'Oil.' }, false],
    ['the same description', { description: '<p>Once.</p>' }, true],
    ['the same title, another description', { title: 'Wax.', description: '<p>Twice.</p>' }, false],
  ])('%s', (_name, fields, expected) => {
    expect(holdsFields(task, fields)).toBe(expected)
  })
})

describe('labelChange', () => {
  const home = { id: 5, name: 'Home' }
  const garden = { id: 6, name: 'Garden' }
  const typed = (name: string, isNew = false) => ({ id: null, name, isNew })
  test.each([
    ['no label, none given', [], null, null],
    ['no label, only spaces typed', [], typed('  '), null],
    ['the label left as it is', [home], home, null],
    ['the label taken off', [home], null, { takeOff: home, putOn: null }],
    ['a label given', [], garden, { takeOff: null, putOn: garden }],
    ['a new label given, without the spaces around it', [], typed(' Attic ', true), { takeOff: null, putOn: typed('Attic', true) }],
    ['another label instead', [home], garden, { takeOff: home, putOn: garden }],
    ['the same label taken off and picked again', [home], { ...home }, null],
    ['the same label taken off and typed again', [home], typed('home'), null],
    ['several labels are never changed', [home, garden], null, null],
  ])('%s', (_name, labels, label, expected) => {
    expect(labelChange(labels, label)).toEqual(expected)
  })
})

describe('labelSuggestions', () => {
  const labels = ['Homelab', 'Garden', 'Home', 'Hi Fi', 'At home'].map((name, i) => ({ id: i + 1, name }))
  test.each([
    ['nothing typed: all, by name', '', ['At home', 'Garden', 'Hi Fi', 'Home', 'Homelab'], null],
    ['names that start with it first, then those that hold it', 'hom', ['Home', 'Homelab', 'At home'], 'hom'],
    ['a name that exists, in any case, is not new', ' HOME ', ['Home', 'Homelab', 'At home'], null],
    ['a name that doesn’t exist can be new', ' Attic ', [], 'Attic'],
  ])('%s', (_name, text, names, newLabel) => {
    const found = labelSuggestions(labels, text)
    expect(found.labels.map((l) => l.name)).toEqual(names)
    expect(found.newLabel).toBe(newLabel)
  })
})

describe('linkAddress', () => {
  test.each([
    ['example.org/seal', 'https://example.org/seal'],
    [' http://example.org ', 'http://example.org'],
    ['localhost:3000', 'https://localhost:3000'],
    ['obsidian://open?vault=a', 'obsidian://open?vault=a'],
    ['mailto:ada@example.org', 'mailto:ada@example.org'],
    ['/tasks/12', '/tasks/12'],
    ['  ', ''],
  ])('“%s” → “%s”', (typed, expected) => {
    expect(linkAddress(typed)).toBe(expected)
  })
})

describe('versionLine', () => {
  test.each([
    ['a tagged commit', 'v1.0.0-0-gabc1234', 'Version 1.0.0 · abc1234'],
    ['one commit past the tag', 'v1.0.0-1-gabc1234', 'Version 1.0.0+1 · abc1234'],
    ['three commits past the tag', 'v1.0.0-3-gabc1234', 'Version 1.0.0+3 · abc1234'],
    ['a number with several digits', 'v12.34.567-89-gabc1234', 'Version 12.34.567+89 · abc1234'],
    ['a commit with no version tag', 'abc1234', 'Unreleased · abc1234'],
    ['files without git', null, 'Unknown version'],
  ])('%s', (_name, fromGit, expected) => {
    expect(versionLine(fromGit)).toBe(expected)
  })
})

describe('finding cards', () => {
  const HOME = { id: 7, name: 'Home' }
  const RADIO = { id: 8, name: 'Amateurfunk' }
  const task = (index: number, title: string, more: { description?: string; labels?: { id: number; name: string }[]; priority?: number } = {}): Card => ({
    id: 100 + index, number: index, title, description: more.description ?? '', labels: more.labels ?? [], priority: priorityInfo(more.priority ?? 0),
    callNumber: '', stamp: { word: '', date: '' }, dateStamps: [], imprint: '', seeAlso: [], hasPencilNotes: false, withdrawn: false,
  })
  const cards = [
    task(6, 'Order 64 screws', { priority: 2 }),
    task(64, '🏠 Repair the antenna', { labels: [HOME, RADIO], priority: 3 }),
    task(640, 'Paint the fence', { description: '<p>Ask the <a href="https://antenna.example/064">neighbour</a></p><p>first</p>', labels: [HOME], priority: 5 }),
    task(7, 'Sort cables', { description: '<p>USB</p><ul><li><p>Room 064</p></li></ul>', priority: 4 }),
    task(8, 'Greet <mention>', { description: '<p>Hello <mention-user data-id="grace" data-label="Grace"></mention-user></p>' }),
  ]
  const query = (q: Partial<FindQuery>): FindQuery => ({ text: '', label: null, lowestPriority: 0, ...q })

  test.each<[string, Partial<FindQuery>, number[]]>([
    ['a number with # finds only that card', { text: '#64' }, [64]],
    ['zeros in front don’t matter', { text: ' #064 ' }, [64]],
    ['a number that no card has finds nothing', { text: '#65' }, []],
    ['a bare number finds that card and the text that holds it', { text: '64' }, [6, 64, 7]],
    ['with zeros in front, the text has to hold it as typed', { text: '064' }, [64, 7]],
    ['a word in the title, in any case', { text: 'ANTENNA' }, [64]],
    ['a word in the description', { text: 'usb' }, [7]],
    ['parts of words, in any order', { text: 'ant rep' }, [64]],
    ['words in title and description together', { text: 'fence neighbour' }, [640]],
    ['every word has to occur', { text: 'antenna fence' }, []],
    ['a word doesn’t run on from one paragraph to the next', { text: 'neighbourfirst' }, []],
    ['nor from the title to the description', { text: 'cablesusb' }, []],
    ['a link’s address isn’t searched', { text: 'example' }, []],
    ['the emoji hidden in front of a title isn’t either', { text: '🏠' }, []],
    ['a mentioned user is found by name', { text: '@grace' }, [8]],
    ['a label finds every card that has it, not only as its first', { label: RADIO }, [64]],
    ['a lowest priority finds the higher ones too', { lowestPriority: 3 }, [64, 640, 7]],
    ['everything filled in has to match: label', { text: 'the', label: RADIO }, [64]],
    ['everything filled in has to match: priority', { text: '#64', lowestPriority: 4 }, []],
    ['nothing filled in finds nothing', { text: '  ' }, []],
  ])('%s', (_name, q, numbers) => {
    expect(finder(cards)(query(q)).map((c) => c.number)).toEqual(numbers)
  })

  const drawers: Drawer[] = [
    { id: 1, name: 'Inbox', cards: [cards[0]] },
    { id: 2, name: 'Open', cards: [cards[1], cards[2]] },
    { id: 3, name: 'Doing', cards: [cards[3], cards[4]] },
  ]
  test.each<[string, string, number[], [number | null, number | null], { drawerId: number; cardId: number } | null]>([
    ['the card with the number typed, even if the one on view matches', '64', [6, 64, 7], [1, 106], { drawerId: 2, cardId: 164 }],
    ['the card on view if it matches', 'x', [6, 64, 640], [2, 740], { drawerId: 2, cardId: 740 }],
    ['the first match in the open drawer', 'x', [6, 640, 7], [2, 164], { drawerId: 2, cardId: 740 }],
    ['the first match in the first drawer that has one', 'x', [640, 7], [1, 106], { drawerId: 2, cardId: 740 }],
    ['nowhere without a match', 'x', [], [1, 106], null],
  ])('a filter starts at %s', (_name, text, numbers, [drawerId, cardId], expected) => {
    const found = cards.filter((c) => numbers.includes(c.number))
    expect(startOfFind(drawers, found, query({ text }), { drawerId, cardId })).toEqual(expected)
  })

  test.each<[Partial<FindQuery>, number, string]>([
    [{ text: ' antenna ', label: HOME, lowestPriority: 3 }, 12, 'Found: “antenna”, Home, High and above · 12 cards'],
    [{ lowestPriority: 5 }, 1, 'Found: DO NOW · 1 card'],
  ])('what was found reads %j, %i → %s', (q, count, line) => {
    expect(foundLine(query(q), count)).toBe(line)
  })

  test('the lowest priorities are named with what lies above them', () => {
    expect([0, 1, 4, 5].map(priorityAndAbove)).toEqual(['Any priority', 'Low and above', 'Urgent and above', 'DO NOW'])
  })

  test('the labels on the cards are listed once each, by name', () => {
    expect(labelsOn(cards)).toEqual([RADIO, HOME])
  })
})
