/**
 * The editor's extensions: those Vikunja 2.8's own editor uses, as far as they decide which HTML it
 * reads and writes (checked against its source, `frontend/src/components/input/editor`), so that a
 * description comes out as it went in. Vikunja's pop-ups (commands, emoji, mentions) are left out.
 */
import { Extension, InputRule, mergeAttributes, Node, type Extensions } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import Link, { isAllowedUri } from '@tiptap/extension-link'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import Typography from '@tiptap/extension-typography'
import { Fragment } from '@tiptap/pm/model'
import { Plugin, TextSelection, type Transaction } from '@tiptap/pm/state'
import { canJoin } from '@tiptap/pm/transform'
import StarterKit from '@tiptap/starter-kit'
import { imageAddress } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import { showImage } from './showImage'

const newItemId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')

/** An attribute kept as it is stored, under the same name. */
const kept = { default: null }

/**
 * Turns the bullet at `pos` (the start of its first line) into a checklist item. The bullets around it
 * stay bullets, in lists of their own; a checklist right before or after it takes the item in.
 */
function bulletToChecklistItem(tr: Transaction, pos: number, checked: boolean) {
  const $pos = tr.doc.resolve(pos)
  const { taskList, taskItem } = tr.doc.type.schema.nodes
  const list = $pos.node(-2)
  const index = $pos.index(-2)
  const bullets = (from: number, to: number) => (from < to ? [list.copy(Fragment.from(list.children.slice(from, to)))] : [])
  const before = bullets(0, index)
  const checklist = taskList.create(null, taskItem.create({ checked, taskId: newItemId() }, $pos.node(-1).content))
  const start = $pos.before(-2) + (before[0]?.nodeSize ?? 0)
  tr.replaceWith($pos.before(-2), $pos.after(-2), [...before, checklist, ...bullets(index + 1, list.childCount)])
  // Into the checklist, its item and the item's first line.
  tr.setSelection(TextSelection.create(tr.doc, start + 3))
  for (const edge of [start + checklist.nodeSize, start]) {
    const { nodeBefore, nodeAfter } = tr.doc.resolve(edge)
    if (nodeBefore?.type === taskList && nodeAfter?.type === taskList && canJoin(tr.doc, edge)) tr.join(edge)
  }
}

/** Checklist items carry an id of their own (`data-task-id`), as Vikunja's do; new and copied items get a new one. */
const ChecklistItem = TaskItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      taskId: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-task-id') || newItemId(),
        renderHTML: ({ taskId }: { taskId?: string | null }) => (taskId ? { 'data-task-id': taskId } : {}),
      },
    }
  },
  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        appendTransaction: (transactions, _before, state) => {
          if (!transactions.some((t) => t.docChanged)) return null
          const seen = new Set<string>()
          const { tr } = state
          state.doc.descendants((node, pos) => {
            if (node.type.name !== this.name) return
            const id = node.attrs.taskId as string | null
            if (id && !seen.has(id)) seen.add(id)
            else tr.setNodeAttribute(pos, 'taskId', newItemId())
          })
          return tr.docChanged ? tr : null
        },
      }),
    ]
  },
  addInputRules() {
    return [
      // `- [ ] `: the dash has already begun a bullet by the time the box is typed (except in a checklist, where it stays).
      new InputRule({
        find: /^(?:[-+*] )?\[([ x]?)\]\s$/,
        handler: ({ state, range, match }) => {
          const { $from } = state.selection
          const checked = match[1] === 'x'
          const parent = $from.node(-1)?.type.name
          if ($from.index(-1) !== 0) return null
          if (parent === this.name) {
            state.tr.delete(range.from, range.to).setNodeAttribute($from.before(-1), 'checked', checked)
          } else if (parent === 'listItem' && $from.node(-2).type.name === 'bulletList') {
            state.tr.delete(range.from, range.to)
            bulletToChecklistItem(state.tr, range.from, checked)
          } else return null
        },
      }),
      ...(this.parent?.() ?? []),
    ]
  },
})

/**
 * Images keep their attributes as stored. Vikunja's editor stores an attached image with its address
 * in `data-src` and `src="#"`. Attached images need the login, so they are loaded with `loadAttachment`.
 */
const imageShownBy = (loadAttachment: LoadAttachment) =>
  Image.extend({
    addAttributes() {
      return { 'data-src': kept, src: kept, alt: kept, title: kept, width: kept, height: kept, id: kept }
    },
    addNodeView() {
      return ({ node }) => {
        const img = document.createElement('img')
        img.alt = node.attrs.alt ?? ''
        if (node.attrs.title) img.title = node.attrs.title
        const destroy = showImage(img, imageAddress(node.attrs['data-src'], node.attrs.src), loadAttachment)
        return { dom: img, ignoreMutation: () => true, destroy }
      }
    },
  }).configure({ allowBase64: true }) // Vikunja's editor drops images stored inside the HTML itself; the catalogue keeps them.

/** A mention of a user, kept as Vikunja stores it; the catalogue shows it but offers no way to add one. */
const Mention = Node.create({
  name: 'mention',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ 'data-id': kept, 'data-label': kept, 'data-mention-suggestion-char': kept }),
  parseHTML: () => [{ tag: 'mention-user' }],
  renderHTML: ({ HTMLAttributes }) => ['mention-user', mergeAttributes(HTMLAttributes)],
})

const COLOUR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i

/** What Vikunja adds to other nodes: which comment a quote answers, and a table cell's colour. */
const VikunjaAttributes = Extension.create({
  name: 'vikunjaAttributes',
  addGlobalAttributes: () => [
    { types: ['blockquote'], attributes: { 'data-comment-id': kept } },
    {
      types: ['tableCell'],
      attributes: {
        backgroundColor: {
          default: null,
          parseHTML: (element: HTMLElement) => element.getAttribute('data-background-color')?.match(COLOUR)?.[0] ?? null,
          renderHTML: ({ backgroundColor: c }: { backgroundColor?: string | null }) =>
            c ? { 'data-background-color': c, style: `background-color: ${c}` } : {},
        },
      },
    },
  ],
})

const LINK_PROTOCOLS = ['ftp', 'git', 'obsidian', 'notion', 'message']

/** Whether the editor keeps a link to this address; it drops others, such as `javascript:`. */
export const canLinkTo = (address: string) => Boolean(isAllowedUri(address, LINK_PROTOCOLS))

export function editorExtensions(loadAttachment: LoadAttachment): Extensions {
  return [
    StarterKit.configure({ link: false }),
    // Text typed after a link isn't part of it.
    Link.extend({ inclusive: false }).configure({
      openOnClick: false,
      protocols: LINK_PROTOCOLS,
      // As in Vikunja, only a full address becomes a link by itself: `README.md` stays text.
      shouldAutoLink: (address) => new RegExp(`^(https?|${LINK_PROTOCOLS.join('|')})://`, 'i').test(address),
      HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' },
    }),
    Typography,
    Subscript,
    Superscript,
    Table,
    TableRow,
    TableHeader,
    TableCell,
    TaskList,
    ChecklistItem.configure({ nested: true, a11y: { checkboxLabel: (node) => node.firstChild?.textContent || 'empty item' } }),
    imageShownBy(loadAttachment),
    Mention,
    VikunjaAttributes,
  ]
}
