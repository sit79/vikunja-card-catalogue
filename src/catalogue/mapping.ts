/**
 * Catalogue mapping: pure functions that turn Vikunja data into catalogue data.
 * No I/O and no React; every rule from docs/decisions.md that can be stated as
 * input → output lives here.
 */
import type { AttachmentRef, Bucket, Comment, Label, Project, ProjectView, Task } from '../vikunja/types'
import type { Cabinet, CabinetWithDrawers, Card, CardLabel, DateStamp, Drawer, FindQuery, PencilNote, Place, Priority, RelatedCard } from './types'
import { ErrorCode, VikunjaError, type TaskChanges } from '../vikunja/client'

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

const BLOCKS = 'p, div, li, h1, h2, h3, h4, h5, h6, blockquote, pre, br'

/** Vikunja's element for a mention of a user. It holds no text: the user's name is in an attribute. */
export const MENTION = 'mention-user'

/** Writes "@" and the user's name into every mention inside an element, so that it can be read. */
export function nameMentions(within: ParentNode): void {
  for (const mention of within.querySelectorAll(MENTION)) {
    const name = mention.getAttribute('data-label') || mention.getAttribute('data-id')
    if (name) mention.textContent = `@${name}`
  }
}

/** Text of an HTML snippet, one line per block element. */
function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  nameMentions(doc)
  for (const el of doc.body.querySelectorAll(BLOCKS)) el.after('\n')
  return (doc.body.textContent ?? '').replace(/\u00a0/g, ' ')
}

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

export interface ChecklistItem { text: string; checked: boolean }

/** Vikunja's checklist item element (TipTap's `taskItem`). */
export const TASK_ITEM = 'li[data-type="taskItem"]'

/** What a checklist item element holds besides its box: its text, with any lists nested in it. */
const besidesBox = (li: Element) => [...li.childNodes].filter((node) => !['LABEL', 'INPUT'].includes(node.nodeName))

/** A checklist item element's text and state; `data-checked` is the truth, as in Vikunja's editor. */
export function checklistItem(li: Element): ChecklistItem {
  const own = li.ownerDocument.createElement('div')
  own.append(...besidesBox(li).map((node) => node.cloneNode(true)))
  own.querySelectorAll('ul, ol').forEach((nested) => nested.remove())
  nameMentions(own)
  return { text: (own.textContent ?? '').trim(), checked: li.getAttribute('data-checked') === 'true' }
}

/**
 * Gives a checklist item the box and the block around its text that Vikunja's editor writes. Other
 * clients may leave them out; Vikunja's editor shows such an item with its box all the same, because
 * TipTap draws the box itself (seen in the Retype view, which uses the same extension). For showing
 * only: what is stored stays as it is.
 */
export function completeChecklistItem(li: Element): void {
  const doc = li.ownerDocument
  const hasBox = [...li.querySelectorAll('input[type="checkbox"]')].some((box) => box.closest(TASK_ITEM) === li)
  if (!hasBox) {
    const label = doc.createElement('label')
    label.append(Object.assign(doc.createElement('input'), { type: 'checkbox' }))
    li.prepend(label)
  }
  const content = besidesBox(li)
  const blocks = content.filter((node) => node.nodeName !== '#text' || node.textContent?.trim())
  if (blocks.length !== 1 || blocks[0].nodeName !== 'DIV') {
    const text = doc.createElement('div')
    text.append(...content)
    li.append(text)
  }
}

/** The checklist items in a description (Vikunja's `taskItem`s, in order) and how many are ticked. */
export function checklist(html: string): { items: ChecklistItem[]; done: number; total: number } {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const items = [...doc.querySelectorAll(TASK_ITEM)].map(checklistItem)
  return { items, done: items.filter((i) => i.checked).length, total: items.length }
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

/** The first line of a pencil note's own words: what it quotes, as a reply does, counts only if there is nothing else. */
function firstLine(html: string): string | null {
  const first = (h: string) => htmlToText(h).split('\n').map((l) => l.trim()).find(Boolean) ?? null
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.body.querySelectorAll('blockquote').forEach((quote) => quote.remove())
  return first(doc.body.innerHTML) ?? first(html)
}

const CROSSED_OUT = { start: '<s>', end: '</s>' }

/** Whether a pencil note is crossed out: one strike-through wraps the whole of it. */
export function isCrossedOut(html: string): boolean {
  if (!html.startsWith(CROSSED_OUT.start) || !html.endsWith(CROSSED_OUT.end)) return false
  // `<s>a</s> or <s>b</s>` starts and ends like the wrapper but isn't one.
  const { childNodes } = new DOMParser().parseFromString(html, 'text/html').body
  return childNodes.length === 1 && childNodes[0].nodeName === 'S'
}

/** Strikes a whole pencil note through; what it says stays as Vikunja stored it. */
export function crossOut(html: string): string {
  return isCrossedOut(html) ? html : CROSSED_OUT.start + html + CROSSED_OUT.end
}

/** Takes the line off a crossed-out pencil note: exactly the wrapper `crossOut` put on. */
export function uncross(html: string): string {
  return isCrossedOut(html) ? html.slice(CROSSED_OUT.start.length, -CROSSED_OUT.end.length) : html
}

/** Plain text as an HTML paragraph. */
function paragraph(text: string): string {
  const p = document.createElement('p')
  p.textContent = text
  return p.outerHTML
}

/** What the user typed in the "Add a pencil note" field, as Vikunja's HTML; empty if there is nothing to add. */
export function typedPencilNote(text: string): string {
  return text.trim() && paragraph(text.trim())
}

/** A pencil note's new HTML after editing: a crossed-out one is edited without its line, and gets it back. */
export function editedPencilNote(stored: string, typed: string): string {
  return isCrossedOut(stored) ? crossOut(typed) : typed
}

/** Whether a pencil note would say nothing: no text, and nothing that shows without text (an image or a mention). */
export function isEmptyPencilNote(html: string): boolean {
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  return !body.textContent?.trim() && !body.querySelector(`img, ${MENTION}`)
}

const MAX_QUOTE = 60

/** The opening of a reply: a short quote of the pencil note it answers. */
export function replyQuote(note: Pick<PencilNote, 'html'>): string {
  const line = firstLine(note.html) ?? '…'
  const cut = line.slice(0, MAX_QUOTE + 1).replace(/\s+\S*$/, '').slice(0, MAX_QUOTE)
  return `<blockquote>${paragraph(line.length > MAX_QUOTE ? `${cut}…` : line)}</blockquote>`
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

/**
 * The task and attachment an image in a description points to, when it is one of Vikunja's
 * attachments. Those need the login to load, so the app downloads them; other images load as they are.
 */
export function vikunjaAttachment(src: string): AttachmentRef | null {
  const m = src.match(/^(?:https?:\/\/[^/]+)?\/api\/v[12]\/tasks\/(\d+)\/attachments\/(\d+)$/)
  return m ? { taskId: Number(m[1]), attachmentId: Number(m[2]) } : null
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

/** Where an image in a description really is: Vikunja's editor stores an attached one's address in `data-src`, with `src="#"`. */
export function imageAddress(dataSrc: string | null, src: string | null): string {
  return dataSrc ?? src ?? ''
}

/** The card (or the pencil note) was changed in Vikunja since the catalogue read it, so saving would overwrite that change. */
export class ChangedMeanwhileError extends Error {
  readonly what: 'card' | 'pencil note'
  constructor(what: 'card' | 'pencil note') {
    super(`The ${what} was changed in Vikunja meanwhile.`)
    this.name = 'ChangedMeanwhileError'
    this.what = what
  }
}

/** A related card is in none of the user's cabinets' drawers (any more), such as one in a project archived since. */
export class CardNotFoundError extends Error {
  constructor() {
    super('The card is in no drawer.')
    this.name = 'CardNotFoundError'
  }
}

/** Vikunja has no label with the name typed (any more), and the user didn't ask for a new one. */
export class NoSuchLabelError extends Error {
  readonly label: string
  constructor(label: string) {
    super(`There is no label ${label}.`)
    this.name = 'NoSuchLabelError'
    this.label = label
  }
}

/** What a call to Vikunja was trying to do, in the slip's words, and what Vikunja no longer has when it answers 404 (null: its own words say it better). */
const ATTEMPTS = {
  'open this card': 'this card',
  'change this card': 'this card',
  'look up this card': 'this card',
  'open this pencil note': 'this pencil note',
  'change this pencil note': 'this pencil note',
  'open this cabinet': 'this cabinet',
  'change this cabinet': 'this cabinet',
  'read the labels': null,
  'add a label': null,
} as const
export type Attempt = keyof typeof ATTEMPTS

/** Vikunja refused a call, with what the call was trying to do. */
export class RefusedError extends Error {
  readonly attempt: Attempt
  readonly refusal: VikunjaError
  constructor(attempt: Attempt, refusal: VikunjaError) {
    super(refusal.message)
    this.name = 'RefusedError'
    this.attempt = attempt
    this.refusal = refusal
  }
}

/** Waits for a call to Vikunja; if Vikunja refuses it, the error says what it was trying to do, for `failureReason`. */
export async function trying<T>(attempt: Attempt, call: Promise<T>): Promise<T> {
  try {
    return await call
  } catch (error) {
    throw error instanceof VikunjaError ? new RefusedError(attempt, error) : error
  }
}

/** Why something didn't work, in words for the error slip. What a refused call was about is known only if it was made with `trying`; otherwise Vikunja's own words are given. */
export function failureReason(error: unknown): string {
  if (error instanceof RefusedError) {
    const { attempt, refusal } = error
    const missing = ATTEMPTS[attempt]
    if (refusal.code === ErrorCode.LabelDoesNotExist) return 'Vikunja no longer has this label'
    if (refusal.status === 403) return `you don’t have permission to ${attempt}`
    if (refusal.status === 412) return 'the drawer is full'
    if (refusal.status === 404 && missing) return `Vikunja no longer has ${missing}`
    return failureReason(refusal)
  }
  if (error instanceof VikunjaError) return `Vikunja said: ${error.message}`
  if (error instanceof ChangedMeanwhileError) return `the ${error.what} was changed in Vikunja meanwhile; copy your text and reload the page`
  if (error instanceof CardNotFoundError) return 'it isn’t in any drawer the catalogue can open'
  if (error instanceof NoSuchLabelError) return `there is no label “${error.label}”; pick “New label: ${error.label}” to add it, or empty the field`
  // fetch rejects with a TypeError when the network or the server can't be reached.
  if (error instanceof TypeError) return 'Vikunja can’t be reached'
  return 'something went wrong'
}

/**
 * The description with one checklist item ticked or unticked (by its position among all items, in
 * document order, as `checklist` counts them). Only that item's `data-checked` and its box's
 * `checked` change; the HTML is edited as text so every other byte stays as Vikunja stored it.
 */
export function toggleChecklistItem(html: string, index: number): string {
  const items = [...html.matchAll(/<li\b[^>]*(?<![\w-])data-type=(["']?)taskItem\1[^>]*>/gi)]
  // The text search must find the same items a parser does; if not (say, a tag inside a comment),
  // leave the HTML alone rather than tick the wrong item.
  if (items.length !== checklist(html).total) return html
  const item = items[index]
  if (!item) return html
  const tag = item[0]
  const checkedAttr = /\bdata-checked=(["'])[^"']*\1|\bdata-checked=[^\s>]*/i
  const ticked = /\bdata-checked=["']?true\b/i.test(tag)
  const newTag = checkedAttr.test(tag)
    ? tag.replace(checkedAttr, `data-checked="${!ticked}"`)
    : tag.replace(/^<li\b/i, `<li data-checked="${!ticked}"`)
  const tagEnd = item.index + tag.length
  const before = html.slice(0, item.index) + newTag

  // The item's own box, if one is stored, sits in its label, before its text and before anything else.
  const rest = html.slice(tagEnd)
  const ownPart = rest.search(/<div\b|<\/li>|<li\b/i)
  const box = rest.match(/<input\b[^>]*>/i)
  if (!box || (ownPart >= 0 && box.index! > ownPart)) return verified(html, index, before + rest)
  const boxTag = box[0]
  const newBox = ticked
    ? boxTag.replace(/\s+checked(=(["'])[^"']*\2|=[^\s>]*)?/i, '')
    : /\schecked\b/i.test(boxTag)
      ? boxTag
      : boxTag.replace(/(\s*\/?>)$/, ' checked="checked"$1')
  return verified(html, index, before + rest.slice(0, box.index) + newBox + rest.slice(box.index! + boxTag.length))
}

/** The edited HTML if, read by a parser, exactly the one item flipped and nothing else changed; else the original. */
function verified(original: string, index: number, edited: string): string {
  const was = checklist(original).items
  const now = checklist(edited).items
  const ok =
    now.length === was.length &&
    now.every((item, i) => item.text === was[i].text && item.checked === (i === index ? !was[i].checked : was[i].checked))
  return ok ? edited : original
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
