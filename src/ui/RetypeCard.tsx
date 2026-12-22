import { useId, useRef, useState } from 'react'
import type { Retyped } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import type { Card } from '../catalogue/types'
import { TypewriterCard } from './TypewriterCard'
import { TypewriterEditor } from './TypewriterEditor'

interface Props {
  card: Card
  loadAttachment: LoadAttachment
  /** Saves what was typed; resolves to whether the card now says so. */
  onSave(typed: Retyped): Promise<boolean>
  /** Takes the card out of the typewriter, dropping what wasn't saved. */
  onClose(): void
  /** A change is on its way to Vikunja: the controls wait. */
  saving: boolean
}

/** The Retype view: the card in the typewriter, with its title and description to edit. */
export function RetypeCard({ card, loadAttachment, onSave, onClose, saving }: Props) {
  const id = useId()
  const titleField = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState(card.title)
  const [description, setDescription] = useState<string | null>(null)

  async function save() {
    if (await onSave({ title, description })) onClose()
    else if (!title.trim()) titleField.current?.focus()
  }

  return (
    <TypewriterCard title={`Retyping card #${card.number}`} saveLabel="Save card" onSave={save} onCancel={onClose} saving={saving}>
      <label htmlFor={`${id}-title`}>Title</label>
      <input
        ref={titleField}
        id={`${id}-title`}
        className="field"
        type="text"
        autoComplete="off"
        autoFocus
        value={title}
        readOnly={saving}
        onChange={(event) => setTitle(event.target.value)}
      />
      <span id={`${id}-description`} className="retype-label">
        Description
      </span>
      <TypewriterEditor html={card.description} onChange={setDescription} labelledBy={`${id}-description`} loadAttachment={loadAttachment} saving={saving} />
      <p className="retype-hint">A line starting with “- [ ] ” becomes a checkbox.</p>
    </TypewriterCard>
  )
}
