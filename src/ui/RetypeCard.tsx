import { useId, useRef, useState } from 'react'
import type { Retyped } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import type { Card } from '../catalogue/types'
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

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    if (await onSave({ title, description })) onClose()
    else if (!title.trim()) titleField.current?.focus()
  }

  return (
    <article className="card-face card-retype ruled" aria-label={`Retyping card #${card.number}`}>
      <h2 className="back-title">Retyping card #{card.number}</h2>
      <form className="retype" onSubmit={save}>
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
        <div className="retype-actions">
          <button type="button" className="btn" disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-ink" disabled={saving}>
            Save card
          </button>
        </div>
      </form>
    </article>
  )
}
