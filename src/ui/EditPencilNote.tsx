import { useId, useState } from 'react'
import { uncross } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import type { Card, PencilNote } from '../catalogue/types'
import { TypewriterEditor } from './TypewriterEditor'

interface Props {
  card: Card
  note: PencilNote
  loadAttachment: LoadAttachment
  /** Saves what was typed (null: nothing); resolves to whether the pencil note now says so. */
  onSave(note: PencilNote, typed: string | null): Promise<boolean>
  /** Takes the pencil note out of the typewriter, dropping what wasn't saved. */
  onClose(): void
  /** A change is on its way to Vikunja: the controls wait. */
  saving: boolean
}

/** One of the user's own pencil notes in the typewriter, in the same editor as the Retype view. */
export function EditPencilNote({ card, note, loadAttachment, onSave, onClose, saving }: Props) {
  const labelId = useId()
  const [typed, setTyped] = useState<string | null>(null)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    if (await onSave(note, typed)) onClose()
  }

  return (
    <article className="card-face card-retype ruled" aria-label={`Editing a pencil note on card #${card.number}`}>
      <h2 className="back-title">Editing a pencil note on card #{card.number}</h2>
      <form className="retype" onSubmit={save}>
        <span id={labelId} className="retype-label">
          Pencil note
        </span>
        {/* A crossed-out pencil note is edited without its line; saving puts it back. */}
        <TypewriterEditor html={uncross(note.html)} autoFocus onChange={setTyped} labelledBy={labelId} loadAttachment={loadAttachment} saving={saving} />
        <div className="retype-actions">
          <button type="button" className="btn" disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-ink" disabled={saving}>
            Save pencil note
          </button>
        </div>
      </form>
    </article>
  )
}
