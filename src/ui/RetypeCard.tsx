import { useId, useRef, useState } from 'react'
import { titleParts, type Retyped, type TypedLabel } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import type { Card, CardLabel } from '../catalogue/types'
import { TracingsLine } from './TracingsLine'
import { TypewriterCard } from './TypewriterCard'
import { TypewriterEditor } from './TypewriterEditor'

interface Props {
  /** The card to retype; null for a new card, which starts blank. */
  card: Card | null
  loadAttachment: LoadAttachment
  /** Reads the labels to suggest. */
  loadLabels(): Promise<CardLabel[]>
  /** Saves what was typed; resolves to whether the card is saved and can leave the typewriter. */
  onSave(typed: Retyped): Promise<boolean>
  /** Takes the card out of the typewriter, dropping what wasn't saved. */
  onClose(): void
  /** A change is on its way to Vikunja: the controls wait. */
  saving: boolean
}

/** The Retype view: the card in the typewriter, with its title, description and label to change, or a blank one to type a new card. */
export function RetypeCard({ card, loadAttachment, loadLabels, onSave, onClose, saving }: Props) {
  const id = useId()
  const titleField = useRef<HTMLInputElement>(null)
  // Kept from the start: `card` is replaced when it is read again after a save that worked only in part.
  const [opened] = useState({ title: card?.title ?? '', description: card?.description ?? '' })
  const [title, setTitle] = useState(titleParts(opened.title).words)
  const [description, setDescription] = useState<string | null>(null)
  const [label, setLabel] = useState<TypedLabel | null>(card?.labels[0] ?? null)

  async function save() {
    if (await onSave({ opened, title, description, label })) onClose()
    else if (!title.trim()) titleField.current?.focus()
  }

  return (
    <TypewriterCard title={card ? `Retyping card #${card.number}` : 'Typing a new card'} saveLabel="Save card" onSave={save} onCancel={onClose} saving={saving}>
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
      <TypewriterEditor html={card?.description ?? ''} onChange={setDescription} labelledBy={`${id}-description`} loadAttachment={loadAttachment} saving={saving} />
      <p className="retype-hint">A line starting with “- [ ] ” becomes a checkbox.</p>
      <TracingsLine card={card} label={label} onChange={setLabel} loadLabels={loadLabels} saving={saving} />
    </TypewriterCard>
  )
}
