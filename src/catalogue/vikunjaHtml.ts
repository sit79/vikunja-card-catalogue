/**
 * Vikunja's HTML: everything that reads, edits or shows the descriptions and pencil notes as Vikunja
 * stores them. Other files ask this one instead of looking for Vikunja's elements themselves, so that all views read them alike.
 */
import DOMPurify from 'dompurify'
import type { AttachmentRef } from '../vikunja/types'
import type { PencilNote } from './types'

const purify = DOMPurify(window)

const BLOCKS = 'p, div, li, h1, h2, h3, h4, h5, h6, blockquote, pre, br'

/** Vikunja's element for a mention of a user. It holds no text: the user's name is in an attribute. */
export const MENTION = 'mention-user'

/** Writes "@" and the user's name into every mention inside an element, so that it can be read. */
function nameMentions(within: ParentNode): void {
  for (const mention of within.querySelectorAll(MENTION)) {
    const name = mention.getAttribute('data-label') || mention.getAttribute('data-id')
    if (name) mention.textContent = `@${name}`
  }
}

/** Text of an HTML snippet, one line per block element. */
export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  nameMentions(doc)
  for (const el of doc.body.querySelectorAll(BLOCKS)) el.after('\n')
  return (doc.body.textContent ?? '').replace(/\u00a0/g, ' ')
}

export interface ChecklistItem { text: string; checked: boolean }

/** Vikunja's checklist item element (TipTap's `taskItem`). */
const TASK_ITEM = 'li[data-type="taskItem"]'

/** What a checklist item element holds besides its box: its text, with any lists nested in it. */
const besidesBox = (li: Element) => [...li.childNodes].filter((node) => !['LABEL', 'INPUT'].includes(node.nodeName))

/** A checklist item element's text and state; `data-checked` is the truth, as in Vikunja's editor. */
function checklistItem(li: Element): ChecklistItem {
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

/**
 * The checklist item that `target` is in, among those shown inside `shown`: its element, its position
 * as `checklist` counts them, and its text. The innermost one: a click in a nested item is for that
 * item, not its parent. Null outside every item.
 */
export function checklistItemAt(target: Element, shown: Element): { element: Element; index: number; text: string } | null {
  const element = target.closest(TASK_ITEM)
  return element && { element, index: [...shown.querySelectorAll(TASK_ITEM)].indexOf(element), text: checklistItem(element).text }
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

/** Where an image in a description really is: Vikunja's editor stores an attached one's address in `data-src`, with `src="#"`. */
export function imageAddress(dataSrc: string | null, src: string | null): string {
  return dataSrc ?? src ?? ''
}

/**
 * The task and attachment an image in a description points to, when it is one of Vikunja's
 * attachments. Those need the login to load, so the app downloads them; other images load as they are.
 */
export function vikunjaAttachment(src: string): AttachmentRef | null {
  const m = src.match(/^(?:https?:\/\/[^/]+)?\/api\/v[12]\/tasks\/(\d+)\/attachments\/(\d+)$/)
  return m ? { taskId: Number(m[1]), attachmentId: Number(m[2]) } : null
}

/**
 * Vikunja's description HTML made safe to show: no scripts, event handlers or form controls
 * other than checklist boxes. Checklist boxes are read-only and named after their item, links
 * open in a new tab, and images that are Vikunja attachments wait for `loadAttachment`
 * (they need the login, so the browser must not fetch them on its own). Mentions show the user's name.
 * The views find these by marks set here: a box by its class `tick` (`Description`, `useKeepFocus`),
 * a waiting image by `data-attachment`, which holds its address (`Description`).
 */
export function sanitiseDescription(html: string): string {
  const fragment = purify.sanitize(html, {
    ADD_TAGS: [MENTION],
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'option'],
    FORBID_ATTR: ['style'],
    RETURN_DOM_FRAGMENT: true,
  }) ?? document.createDocumentFragment()
  nameMentions(fragment)
  fragment.querySelectorAll(TASK_ITEM).forEach(completeChecklistItem)
  for (const input of fragment.querySelectorAll('input')) {
    const li = input.closest(TASK_ITEM)
    if (input.type !== 'checkbox' || !li) {
      input.remove()
      continue
    }
    const item = checklistItem(li)
    input.toggleAttribute('checked', item.checked)
    input.className = 'tick'
    input.setAttribute('aria-label', item.text)
  }
  for (const link of fragment.querySelectorAll('a[href]')) {
    link.setAttribute('target', '_blank')
    link.setAttribute('rel', 'noopener noreferrer')
  }
  for (const img of fragment.querySelectorAll('img')) {
    const src = imageAddress(img.getAttribute('data-src'), img.getAttribute('src'))
    if (vikunjaAttachment(src)) {
      img.setAttribute('data-attachment', src)
      img.removeAttribute('src')
    } else if (src) img.setAttribute('src', src)
  }
  const holder = document.createElement('div')
  holder.append(fragment)
  return holder.innerHTML
}
