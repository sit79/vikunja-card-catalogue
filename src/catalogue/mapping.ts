/**
 * Catalogue mapping: pure functions that turn Vikunja data into catalogue data.
 * No I/O and no React; every rule from docs/decisions.md that can be stated as
 * input → output lives here, except those for the stored HTML, which are in vikunjaHtml.ts.
 */
import type { Bucket, Comment, Label, Project, ProjectView, Task } from '../vikunja/types'
import type { Cabinet, CabinetWithDrawers, Card, CardLabel, DateStamp, Drawer, FindQuery, PencilNote, Place, Priority, RelatedCard } from './types'
import type { TaskChanges } from '../vikunja/client'
import { checklist, htmlToText } from './vikunjaHtml'

/** The project's kanban view: the one the catalogue shows as drawers. */
export function kanbanView(project: Project): ProjectView | undefined {
  return project.views?.find((v) => v.view_kind === 'kanban')
}

/**
 * A cabinet is every project that isn't archived and has a kanban view. Vikunja's
 * pseudo-projects (such as Favorites) have negative ids and are never cabinets.
 */
export function isCabinet(project: Project): boolean {
  return project.id > 0 && !project.is_archived && kanbanView(project) !== undefined
}

/** A kanban bucket becomes a drawer; its tasks become cards with everything the front shows. */
export function toDrawer(
  bucket: Bucket,
  cabinet: { id: number; name: string; view: Pick<Cabinet['view'], 'default_bucket_id' | 'done_bucket_id'> },
  cabinets: Pick<Cabinet, 'id' | 'name'>[],
  withdrawalCabinetId: number | null,
): Drawer {
  const inWithdrawalCabinet = cabinet.id === withdrawalCabinetId
  const word = stampWord(bucket, cabinet.view, inWithdrawalCabinet)
  return {
    id: bucket.id,
    name: bucket.title,
    cards: (bucket.tasks ?? []).map((t) => {
      const description = t.description ?? ''
      return {
        id: t.id,
        number: t.index,
        title: t.title,
        callNumber: callNumber(t),
        stamp: { word, date: stampDate(word, t) },
        dateStamps: dateStamps(t),
        imprint: imprint(cabinet.name, bucket.title, t.created, description),
        description,
        seeAlso: seeAlso(t, cabinets, withdrawalCabinetId),
        labels: (t.labels ?? []).map(toCardLabel),
        hasPencilNotes: Boolean(t.comments?.length),
        priority: priorityInfo(t.priority),
        withdrawn: inWithdrawalCabinet,
      }
    }),
  }
}

const MAX_SHORT_FORM = 6
/** The call number prefix of a card with no label. */
const NO_LABEL = 'GEN'

/**
 * The up-to-six-letter form of a label used in call numbers. A `Call number: XXX` line in the
 * label's description wins. Otherwise a label of up to six letters is used whole; a longer label
 * of several words or in CamelCase uses the first letter of each word; any other longer label
 * keeps its first letter and drops the vowels after it. Always in capitals, never more than six.
 */
export function shortForm(label: Pick<Label, 'title' | 'description'>): string {
  const set = htmlToText(label.description ?? '').match(/^\s*call number:\s*(\S+)/im)
  if (set) return set[1].replace(/[^\p{L}\p{N}]/gu, '').toUpperCase().slice(0, MAX_SHORT_FORM)

  const words = label.title
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  const whole = words.join('').toUpperCase()
  if (whole.length <= MAX_SHORT_FORM) return whole
  if (words.length > 1) return words.map((w) => w[0]).join('').toUpperCase().slice(0, MAX_SHORT_FORM)
  return (whole[0] + whole.slice(1).replace(/[AEIOUÄÖÜ]/g, '')).slice(0, MAX_SHORT_FORM)
}

/**
 * The emoji at the start of a title, with the spaces around them. An emoji is a character shown as a
 * picture, with its skin tone or variation mark and whatever is joined to it (👩‍💻), or a keycap (1️⃣).
 * Digits and symbols shown as text (3, #, ©) are none.
 */
const LEADING_EMOJI = (() => {
  const mark = String.raw`[\uFE0F\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*`
  // Newer emoji are pictures by themselves; older symbols (✂, ❤) only with a mark after them.
  const picture = String.raw`(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FAFF}])\p{Emoji}|\p{Extended_Pictographic}(?=\uFE0F|\p{Emoji_Modifier}))(?!\uFE0E)`
  const joined = String.raw`(?:\u200D\p{Emoji}${mark})*`
  const keycap = String.raw`[0-9#*]\uFE0F?\u20E3`
  return new RegExp(String.raw`^\s*(?:(?:${picture}${mark}${joined}|${keycap})\s*)+`, 'u')
})()

/** A title as stored, taken apart: the emoji at its start, which the catalogue hides, and the words it shows. A title of only emoji is all words. */
export function titleParts(title: string): { emoji: string; words: string } {
  const emoji = title.match(LEADING_EMOJI)?.[0] ?? ''
  const words = title.slice(emoji.length)
  return words ? { emoji, words } : { emoji: '', words: title }
}

/** The cutter from the title: its first letter or digit and 10 + (id mod 89), e.g. S58. */
export function titleCutter(task: Pick<Task, 'id' | 'title'>): string {
  const first = titleParts(task.title).words.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? 'X'
  return `${first}${10 + (task.id % 89)}`
}

/** Short form of the first label (or GEN), card number and title cutter, e.g. `AFU 12 S58`. */
export function callNumber(task: Pick<Task, 'id' | 'index' | 'title' | 'labels'>): string {
  const first = task.labels?.[0]
  return `${first ? shortForm(first) : NO_LABEL} ${task.index} ${titleCutter(task)}`
}

/** The word on a card's stamp, from the drawer it is in. */
export function stampWord(
  bucket: Pick<Bucket, 'id' | 'title'>,
  view: Pick<ProjectView, 'default_bucket_id' | 'done_bucket_id'>,
  inWithdrawalCabinet: boolean,
): string {
  if (inWithdrawalCabinet) return 'Withdrawn'
  if (bucket.id === view.default_bucket_id) return 'Received'
  if (bucket.id === view.done_bucket_id) return 'Completed'
  const name = bucket.title.trim().toLowerCase()
  if (name === 'open') return 'Shelved'
  if (name === 'doing') return 'On loan'
  return bucket.title.toUpperCase()
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** Vikunja's zero time marks a date that was never set. */
function isSet(date: string | null | undefined): date is string {
  return !!date && !date.startsWith('0001-')
}

/** A date as a stamp prints it, e.g. `14 MAR 2026`, in the user's time zone. */
export function formatStampDate(date: string): string {
  const d = new Date(date)
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** The stamp's date: received for Received, completed for Completed, last changed for every other stamp. */
export function stampDate(word: string, task: Pick<Task, 'created' | 'updated' | 'done_at'>): string {
  if (word === 'Received') return formatStampDate(task.created)
  if (word === 'Completed' && isSet(task.done_at)) return formatStampDate(task.done_at)
  return formatStampDate(task.updated)
}

/** A card's title as its tab shows it: without the emoji at its start, cut to 20 characters plus "…" when longer than 22. */
export function tabTitle(title: string): string {
  const { words } = titleParts(title)
  return words.length > 22 ? `${words.slice(0, 20)}…` : words
}

/** The imprint line: cabinet › drawer, year received and, when there is a checklist, its progress. */
export function imprint(cabinetName: string, drawerName: string, created: string, description: string): string {
  const line = `${cabinetName} › ${drawerName}, ${new Date(created).getFullYear()}.`
  const { done, total } = checklist(description)
  return total ? `${line} Checklist ${done}/${total}.` : line
}

/** Marks a withdrawn card in the see-also, in place of its cabinet's name. */
const WITHDRAWN_MARK = '†'

/**
 * The see-also: all of a card's related cards, whatever the kind of relation. Those in its own cabinet come
 * first, then the other cabinets' in their order. A related task outside every cabinet isn't a card and is left out.
 */
export function seeAlso(
  task: Pick<Task, 'project_id' | 'related_tasks'>,
  cabinets: Pick<Cabinet, 'id' | 'name'>[],
  withdrawalCabinetId: number | null,
): RelatedCard[] {
  // Two tasks can be related in several ways; each is named once.
  const related = [...new Map(Object.values(task.related_tasks ?? {}).flat().map((r) => [r.id, r])).values()]
  const own = (c: { id: number }) => c.id === task.project_id
  return [...cabinets.filter(own), ...cabinets.filter((c) => !own(c))].flatMap((c) => {
    const withdrawn = c.id === withdrawalCabinetId
    return related
      .filter((r) => r.project_id === c.id)
      .sort((a, b) => a.index - b.index)
      .map((r) => {
        const number = `#${r.index}`
        const name = own(c) && !withdrawn ? number : `${c.name} ${number}`
        return { id: r.id, cabinetId: c.id, title: r.title, printed: withdrawn ? `${number}${WITHDRAWN_MARK}` : name, name }
      })
  })
}

/** A Vikunja label as the Retype view shows it. */
export function toCardLabel(label: Pick<Label, 'id' | 'title'>): CardLabel {
  return { id: label.id, name: label.title }
}

/** The priority names in Vikunja's order: the index is the priority value. */
export const PRIORITY_NAMES: Priority['name'][] = ['Unset', 'Low', 'Medium', 'High', 'Urgent', 'DO NOW']
const HIGH = '#d9822b'
const URGENT = '#c0392b'

/** Vikunja's priority 0–5 as the catalogue shows it; anything else is Unset. */
export function priorityInfo(n: number): Priority {
  const p = Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0
  return { value: p, name: PRIORITY_NAMES[p], clip: p === 3 ? HIGH : p >= 4 ? URGENT : null, doNow: p === 5 }
}

/** What was typed in the Retype view, and what it opened with: the title as typed, without the emoji that was hidden, its description's HTML (null when nothing was typed there) and its label. */
export interface Retyped {
  /** The card's title and description as stored when the Retype view opened; empty for a new card. What was typed is compared with these, also when the card has been read again since. */
  opened: Pick<Card, 'title' | 'description'>
  title: string
  description: string | null
  label: TypedLabel | null
}

/**
 * The label in the Retype view: one of the user's labels, or a name as typed. `isNew` means the user
 * picked "New label: …"; only then may a label be created.
 */
export type TypedLabel = CardLabel | { id: null; name: string; isNew: boolean }

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The label with this name: exactly this one if there is one, else in any case. */
export function labelNamed<T>(labels: T[], name: string, nameOf: (label: T) => string): T | undefined {
  return labels.find((l) => nameOf(l) === name.trim()) ?? labels.find((l) => sameName(nameOf(l), name))
}

/** Which label retyping takes off the card and which it puts on; null when nothing changes. A card with several labels is left alone. */
export function labelChange(labels: CardLabel[], typed: TypedLabel | null): { takeOff: CardLabel | null; putOn: TypedLabel | null } | null {
  if (labels.length > 1) return null
  const current = labels[0] ?? null
  const label = typed && typed.id === null ? { ...typed, name: typed.name.trim() } : typed
  const putOn = label?.name ? label : null
  if (!putOn) return current && { takeOff: current, putOn: null }
  if (current && (putOn.id === null ? sameName(putOn.name, current.name) : putOn.id === current.id)) return null
  return { takeOff: current, putOn }
}

/**
 * What the label field offers for the text typed: the labels whose name holds it, those that start
 * with it first, and the name for a new label when no label has it yet.
 */
export function labelSuggestions(labels: CardLabel[], text: string): { labels: CardLabel[]; newLabel: string | null } {
  const typed = text.trim().toLowerCase()
  const starts = (l: CardLabel) => (l.name.toLowerCase().startsWith(typed) ? 0 : 1)
  return {
    labels: labels
      .filter((l) => l.name.toLowerCase().includes(typed))
      .sort((a, b) => starts(a) - starts(b) || a.name.localeCompare(b.name)),
    newLabel: typed && !labelNamed(labels, typed, (l) => l.name) ? text.trim() : null,
  }
}

/**
 * The fields retyping changed, for Vikunja: a title without the spaces around it, and nothing that
 * stayed the same. The emoji hidden while retyping go back in front, unless others were typed there.
 */
export function retypedFields({ opened, ...typed }: Omit<Retyped, 'label'>): Pick<TaskChanges, 'title' | 'description'> {
  const { emoji, words } = titleParts(opened.title)
  const typedTitle = typed.title.trim()
  const title = LEADING_EMOJI.test(typedTitle) ? typedTitle : emoji + typedTitle
  return {
    ...(typed.title !== words && typedTitle !== words && title !== opened.title ? { title } : {}),
    ...(typed.description !== null && typed.description !== opened.description ? { description: typed.description } : {}),
  }
}

/** Whether saving a retyped field would overwrite what was changed in Vikunja since the Retype view opened. Not if Vikunja already holds what was typed. */
export function wouldOverwrite(typed: string | undefined, opened: string, now: string): boolean {
  return typed !== undefined && now !== opened && now !== typed
}

/** Whether Vikunja's card holds these retyped fields already: a call can reach Vikunja although its reply is lost. */
export function holdsFields(task: Pick<Task, 'title' | 'description'>, fields: Pick<TaskChanges, 'title' | 'description'>): boolean {
  return (fields.title === undefined || task.title === fields.title) && (fields.description === undefined || (task.description ?? '') === fields.description)
}

/** The address for a link as typed: `example.org` becomes `https://example.org`; empty if nothing was typed. */
export function linkAddress(typed: string): string {
  const address = typed.trim()
  return !address || /^([a-z][a-z0-9+.-]*:\/\/|mailto:|tel:|[/#])/i.test(address) ? address : `https://${address}`
}

/** A drawer the card can be filed into. */
export interface FileTarget { cabinetId: number; drawerId: number; name: string; here: boolean }
/** The drawers of one cabinet in the File panel: refile into them, or restore a withdrawn card into them. */
export interface FileGroup { cabinetId: number; cabinetName: string; verb: 'Refile' | 'Restore'; targets: FileTarget[] }

/**
 * What the File panel offers for a card: the current cabinet's drawers first (the current drawer
 * marked here), then the other cabinets' drawers; the withdrawal cabinet only as Withdraw. A
 * withdrawn card is restored to the drawers of all other cabinets instead.
 */
export function fileTargets(
  where: Place,
  cabinets: CabinetWithDrawers[],
  withdrawalCabinetId: number | null,
): { groups: FileGroup[]; withdrawTo: { cabinetId: number; name: string } | null } {
  const withdrawal = cabinets.find((c) => c.id === withdrawalCabinetId) ?? null
  const withdrawn = withdrawal?.id === where.cabinetId
  const current = cabinets.filter((c) => c.id === where.cabinetId && !withdrawn)
  const others = cabinets.filter((c) => c.id !== where.cabinetId && c !== withdrawal && c.drawers.length > 0)
  const groups = [...current, ...others].map((c) => ({
    cabinetId: c.id,
    cabinetName: c.name,
    verb: withdrawn ? ('Restore' as const) : ('Refile' as const),
    targets: c.drawers.map((d) => ({ cabinetId: c.id, drawerId: d.id, name: d.name, here: c.id === where.cabinetId && d.id === where.drawerId })),
  }))
  return { groups, withdrawTo: withdrawal && !withdrawn ? { cabinetId: withdrawal.id, name: withdrawal.name } : null }
}

/**
 * The user's withdrawal cabinet from the deploy-time configuration
 * (`{"withdrawalCabinets": {"<username>": <project id>}}`); null without a valid entry.
 */
export function withdrawalCabinetFor(config: unknown, username: string): number | null {
  const cabinets = (config as { withdrawalCabinets?: unknown } | null)?.withdrawalCabinets
  if (typeof cabinets !== 'object' || cabinets === null || Array.isArray(cabinets) || !Object.hasOwn(cabinets, username)) return null
  const id = (cabinets as Record<string, unknown>)[username]
  return Number.isInteger(id) && (id as number) > 0 ? (id as number) : null
}

/** The card that comes forward when a card leaves its drawer: the next one, or after the last card the one before it. */
export function cardAfterRefile(cards: { id: number }[], refiledId: number): number | null {
  const i = cards.findIndex((c) => c.id === refiledId)
  const rest = cards.filter((c) => c.id !== refiledId)
  return rest[Math.min(Math.max(i, 0), rest.length - 1)]?.id ?? null
}

/**
 * The date stamps on the back: received, last changed and, for a done card, completed. The date alone
 * doesn't make a card done: Vikunja also sets it on one withdrawn into a drawer that is the done drawer too.
 */
export function dateStamps(task: Pick<Task, 'created' | 'updated' | 'done' | 'done_at'>): DateStamp[] {
  return [
    { label: 'Received', date: formatStampDate(task.created) },
    { label: 'Last changed', date: formatStampDate(task.updated) },
    ...(task.done && isSet(task.done_at) ? [{ label: 'Completed', date: formatStampDate(task.done_at) }] : []),
  ]
}

/** A Vikunja comment as a pencil note, as the user with this id sees it. */
export function toPencilNote({ id, comment, created, author }: Comment, userId: number): PencilNote {
  return { id, html: comment, created, author: author.name || author.username, own: author.id === userId }
}

/**
 * How the back's room is reckoned, in handwritten lines (an estimate: the catalogue can't measure
 * text in advance, and the split has to stay the same on every screen).
 */
const PENCIL_CHARS_PER_LINE = 40
/** A pencil note longer than this collapses with "read more". */
const PENCIL_NOTE_LINES_SHOWN = 4
/** The back also holds the date stamps; continuation cards hold only pencil notes. */
const BACK_LINES = 8
const CONTINUATION_CARD_LINES = 14

function handwrittenLines(html: string): number {
  return htmlToText(html)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .reduce((sum, l) => sum + Math.ceil(l.length / PENCIL_CHARS_PER_LINE), 0)
}

/** A pencil note too long to show whole on the back: it collapses with "read more". */
export function isLongPencilNote(html: string): boolean {
  return handwrittenLines(html) > PENCIL_NOTE_LINES_SHOWN
}

/**
 * The pencil notes, newest first, split over the back and its continuation cards: each card holds
 * as many as fit, a long one counting as collapsed, plus a line for each one's signature.
 */
export function continuationCards<N extends Pick<PencilNote, 'html' | 'created'>>(notes: N[]): N[][] {
  const newestFirst = [...notes].sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
  const cards: N[][] = [[]]
  let room = BACK_LINES
  for (const note of newestFirst) {
    const lines = Math.min(handwrittenLines(note.html), PENCIL_NOTE_LINES_SHOWN) + 1
    if (lines > room && cards[cards.length - 1].length > 0) {
      cards.push([])
      room = CONTINUATION_CARD_LINES
    }
    cards[cards.length - 1].push(note)
    room -= lines
  }
  return cards
}

/**
 * What the catalogue says about its own version, from what git says about the commit it was built from:
 * the nearest version tag, the commits since and the short hash ("v1.0.0-3-gabc1234"), only the hash if
 * there is no such tag, or null without git (see `scripts/version-from-git.sh`).
 */
export function versionLine(fromGit: string | null): string {
  if (!fromGit) return 'Unknown version'
  const tagged = /^v(\d+\.\d+\.\d+)-(\d+)-g([0-9a-f]+)$/.exec(fromGit)
  if (!tagged) return `Unreleased · ${fromGit}`
  const [, number, commitsSince, hash] = tagged
  return `Version ${number}${commitsSince === '0' ? '' : `+${commitsSince}`} · ${hash}`
}

/** The card number typed, zeros in front left out; `only` when it was typed with # and so can't be a word. Null for anything else. */
function typedNumber(text: string): { number: number; only: boolean } | null {
  const typed = text.trim().match(/^(#?)(\d+)$/)
  return typed && { number: Number(typed[2]), only: typed[1] !== '' }
}

/** Whether nothing was filled in to find cards by. */
export function isBlank({ text, label, lowestPriority }: FindQuery): boolean {
  return !text.trim() && !label && !lowestPriority
}

/**
 * Finds cards by what was filled in, in the order given. The cards' texts are read out of their HTML
 * once, so that finding again with every letter typed is quick. Nothing filled in finds nothing.
 */
export function finder(cards: Card[]): (query: FindQuery) => Card[] {
  const read = cards.map((card) => ({ card, text: `${titleParts(card.title).words}\n${htmlToText(card.description)}`.toLowerCase() }))
  return (query) => {
    if (isBlank(query)) return []
    const typed = typedNumber(query.text)
    const words = query.text.toLowerCase().split(/\s+/).filter(Boolean)
    return read
      .filter(({ card, text }) =>
        (card.number === typed?.number || (!typed?.only && words.every((word) => text.includes(word)))) &&
        (!query.label || card.labels.some((l) => l.id === query.label!.id)) &&
        card.priority.value >= query.lowestPriority)
      .map(({ card }) => card)
  }
}

/**
 * Where to go once cards were found: to the one with the number typed, else the one on view if it was
 * found, else the first one found in the open drawer, else in the first drawer that has one.
 */
export function startOfFind(
  drawers: Drawer[],
  found: Card[],
  query: FindQuery,
  at: { drawerId: number | null; cardId: number | null },
): { drawerId: number; cardId: number } | null {
  const number = typedNumber(query.text)?.number
  const openDrawer = drawers.find((d) => d.id === at.drawerId)
  const card =
    found.find((c) => c.number === number) ??
    found.find((c) => c.id === at.cardId) ??
    openDrawer?.cards.find((c) => found.includes(c)) ??
    drawers.flatMap((d) => d.cards).find((c) => found.includes(c))
  const drawer = card && drawers.find((d) => d.cards.includes(card))
  return drawer ? { drawerId: drawer.id, cardId: card.id } : null
}

export const cardCount = (n: number) => (n === 1 ? '1 card' : `${n} cards`)

/** A lowest priority in words. */
export function priorityAndAbove(value: number): string {
  if (value === 0) return 'Any priority'
  return value === PRIORITY_NAMES.length - 1 ? PRIORITY_NAMES[value] : `${PRIORITY_NAMES[value]} and above`
}

/** The line that says what was found while only those cards are shown. */
export function foundLine({ text, label, lowestPriority }: FindQuery, count: number): string {
  const by = [text.trim() && `“${text.trim()}”`, label?.name, lowestPriority > 0 && priorityAndAbove(lowestPriority)].filter(Boolean)
  return `Found: ${by.join(', ')} · ${cardCount(count)}`
}

/** The labels on these cards, once each, by name; also `chosen`, which may be on none of them any more. */
export function labelsOn(cards: Card[], chosen: CardLabel | null = null): CardLabel[] {
  return [...new Map([...(chosen ? [chosen] : []), ...cards.flatMap((c) => c.labels)].map((l) => [l.id, l])).values()].sort((a, b) => a.name.localeCompare(b.name))
}
