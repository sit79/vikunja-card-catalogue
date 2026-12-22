import type { Editor } from '@tiptap/core'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { useEffect, useId, useRef, useState } from 'react'
import { linkAddress } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import { canLinkTo, editorExtensions } from './editorExtensions'

interface Props {
  /** The HTML to start from, as Vikunja stores it; later changes to it are ignored. */
  html: string
  /** The typed HTML after each change; null when it is back to what it was at the start. */
  onChange(html: string | null): void
  /** The id of the editor's label. */
  labelledBy: string
  loadAttachment: LoadAttachment
  /** Starts with the cursor at the end of the text. */
  autoFocus?: boolean
  /** A change is on its way to Vikunja: the editor waits. */
  saving: boolean
}

/** Empty lines at the end don't count as a change: the editor itself adds one after a closing list, quote or heading. */
const withoutBlankEnd = (html: string) => html.replace(/(<p><\/p>)+$/, '')

/** The rich-text editor for Vikunja's HTML: a row of typewriter keys above the typed text. */
export function TypewriterEditor({ html, onChange, labelledBy, loadAttachment, autoFocus = false, saving }: Props) {
  const [extensions] = useState(() => editorExtensions(loadAttachment))
  // The HTML at the start as the editor itself writes it, which can differ from the stored HTML in ways nobody typed.
  const atStart = useRef<string | null>(null)
  const editor = useEditor({
    extensions,
    content: html,
    autofocus: autoFocus && 'end',
    parseOptions: { preserveWhitespace: true },
    editorProps: { attributes: { class: 'description typed-page', role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': labelledBy } },
    onCreate({ editor }) {
      atStart.current = withoutBlankEnd(editor.getHTML())
    },
    onUpdate({ editor }) {
      if (atStart.current === null) return
      const typed = editor.getHTML()
      onChange(withoutBlankEnd(typed) === atStart.current ? null : typed)
    },
  })

  useEffect(() => editor.setEditable(!saving, false), [editor, saving])

  return (
    <div className="typewriter">
      <Keys editor={editor} saving={saving} />
      <EditorContent editor={editor} />
    </div>
  )
}

interface Key {
  name: string
  face: string
  isOn(editor: Editor): boolean
  press(editor: Editor): void
}

const KEYS: Key[] = [
  { name: 'Bold', face: 'B', isOn: (e) => e.isActive('bold'), press: (e) => e.chain().focus().toggleBold().run() },
  { name: 'Italic', face: 'I', isOn: (e) => e.isActive('italic'), press: (e) => e.chain().focus().toggleItalic().run() },
  { name: 'Underline', face: 'U', isOn: (e) => e.isActive('underline'), press: (e) => e.chain().focus().toggleUnderline().run() },
  { name: 'Strikethrough', face: 'S', isOn: (e) => e.isActive('strike'), press: (e) => e.chain().focus().toggleStrike().run() },
  {
    name: 'Heading',
    face: 'H',
    isOn: (e) => e.isActive('heading'),
    // A heading of any level becomes a paragraph again.
    press: (e) => (e.isActive('heading') ? e.chain().focus().setParagraph().run() : e.chain().focus().setHeading({ level: 2 }).run()),
  },
  { name: 'Bullet list', face: '•', isOn: (e) => e.isActive('bulletList'), press: (e) => e.chain().focus().toggleBulletList().run() },
  { name: 'Numbered list', face: '1.', isOn: (e) => e.isActive('orderedList'), press: (e) => e.chain().focus().toggleOrderedList().run() },
  { name: 'Checklist', face: '☐', isOn: (e) => e.isActive('taskList'), press: (e) => e.chain().focus().toggleTaskList().run() },
  { name: 'Quote', face: '”', isOn: (e) => e.isActive('blockquote'), press: (e) => e.chain().focus().toggleBlockquote().run() },
  {
    name: 'Code',
    face: '<>',
    isOn: (e) => e.isActive('code') || e.isActive('codeBlock'),
    press: (e) => (e.isActive('codeBlock') ? e.chain().focus().toggleCodeBlock().run() : e.chain().focus().toggleCode().run()),
  },
]

/** The row of typewriter keys. The Link key opens a field for the address below the row. */
function Keys({ editor, saving }: { editor: Editor; saving: boolean }) {
  const on = useEditorState({ editor, selector: ({ editor }) => [...KEYS.filter((k) => k.isOn(editor)).map((k) => k.name), ...(editor.isActive('link') ? ['Link'] : [])] })
  const [linking, setLinking] = useState(false)
  const key = (name: string, face: string, press: () => void) => (
    <button
      key={name}
      type="button"
      className={`key key-${name.toLowerCase().replace(' ', '-')}`}
      aria-label={name}
      title={name}
      aria-pressed={on.includes(name)}
      disabled={saving}
      // The text keeps its selection, and an iPhone its keyboard.
      onMouseDown={(event) => event.preventDefault()}
      onClick={press}
    >
      {face}
    </button>
  )
  return (
    <>
      <div className="keys" role="toolbar" aria-label="Formatting">
        {KEYS.map((k) => key(k.name, k.face, () => k.press(editor)))}
        {key('Link', 'link', () => setLinking((l) => !l))}
      </div>
      {linking && <LinkField editor={editor} saving={saving} onDone={() => setLinking(false)} />}
    </>
  )
}

/** The address of the link at the cursor or for the selected text; saved empty, it takes the link off. */
function LinkField({ editor, saving, onDone }: { editor: Editor; saving: boolean; onDone(): void }) {
  const id = useId()
  const [address, setAddress] = useState<string>(() => editor.getAttributes('link').href ?? '')
  const [refused, setRefused] = useState(false)

  function setLink() {
    const href = linkAddress(address)
    if (href && !canLinkTo(href)) return setRefused(true)
    const text = editor.chain().focus()
    if (!href) text.extendMarkRange('link').unsetLink().run()
    else if (editor.state.selection.empty && !editor.isActive('link')) {
      // Nothing is selected: the address itself becomes the linked text.
      text.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run()
    } else text.extendMarkRange('link').setLink({ href }).run()
    onDone()
  }

  return (
    <div className="link-field">
      <label htmlFor={id}>Link to</label>
      <input
        id={id}
        className="field"
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="off"
        autoFocus
        placeholder="https://"
        value={address}
        readOnly={saving}
        onChange={(event) => {
          setAddress(event.target.value)
          setRefused(false)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          // Enter sets the link; it doesn't save the card.
          event.preventDefault()
          setLink()
        }}
      />
      <button type="button" className="btn btn-small" disabled={saving} onClick={setLink}>
        Set link
      </button>
      {refused && (
        <p className="link-refused" role="alert">
          This kind of address can’t be linked.
        </p>
      )}
    </div>
  )
}
