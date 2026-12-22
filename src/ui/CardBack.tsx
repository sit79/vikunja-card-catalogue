import { useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { continuationCards, failureReason, formatStampDate, isCrossedOut, isLongPencilNote, replyQuote, typedPencilNote } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import type { Card, PencilNote } from '../catalogue/types'
import { Description } from './Description'

interface Props {
  card: Card
  loadPencilNotes(cardId: number): Promise<PencilNote[]>
  loadAttachment: LoadAttachment
  draft: PencilNoteDraft
  onDraft(draft: PencilNoteDraft): void
  /** Adds a pencil note, as HTML; resolves to null if Vikunja didn't take it. */
  onAdd(html: string): Promise<PencilNote | null>
  /** Crosses out a pencil note or uncrosses it; resolves to null if Vikunja didn't take it. */
  onToggleCrossedOut(note: PencilNote): Promise<PencilNote | null>
  /** A change is on its way to Vikunja: the controls wait. */
  saving: boolean
}

/** A pencil note being typed. */
export interface PencilNoteDraft {
  text: string
  /** The pencil note it replies to, if any. */
  replyTo: PencilNote | null
}
export const NO_DRAFT: PencilNoteDraft = { text: '', replyTo: null }

type PencilNotes = { status: 'reading' } | { status: 'failed'; reason: string } | { status: 'read'; notes: PencilNote[] }

/**
 * The back of the card: "Card #index", its date stamps and every pencil note, newest first. Pencil
 * notes that don't fit go on continuation cards stapled behind it, turned with ‹ › ("Card 2 of 3").
 */
export function CardBack({ card, loadPencilNotes, loadAttachment, draft, onDraft, onAdd, onToggleCrossedOut, saving }: Props) {
  const [pencilNotes, setPencilNotes] = useState<PencilNotes>({ status: 'reading' })
  // Which card of the back is on top: 0 is the back itself, then its continuation cards.
  const [onTop, setOnTop] = useState(0)
  // Goes up to read the pencil notes again.
  const [reading, setReading] = useState(0)

  const fieldId = useId()
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    loadPencilNotes(card.id).then(
      (notes) => live && setPencilNotes({ status: 'read', notes }),
      (error: unknown) => live && setPencilNotes({ status: 'failed', reason: failureReason(error) }),
    )
    return () => {
      live = false
    }
  }, [card.id, loadPencilNotes, reading])

  async function add(event: React.FormEvent) {
    event.preventDefault()
    const html = typedPencilNote(draft.text)
    if (!html || saving || pencilNotes.status === 'reading') return
    const added = await onAdd(draft.replyTo ? replyQuote(draft.replyTo) + html : html)
    if (!added) return
    onDraft(NO_DRAFT)
    if (pencilNotes.status === 'failed') setReading((n) => n + 1)
    else setPencilNotes((p) => (p.status === 'read' ? { ...p, notes: [...p.notes, added] } : p))
  }

  async function toggleCrossedOut(note: PencilNote) {
    const saved = await onToggleCrossedOut(note)
    if (saved) setPencilNotes((p) => (p.status === 'read' ? { ...p, notes: p.notes.map((n) => (n.id === saved.id ? saved : n)) } : p))
  }

  /** Makes the field a reply to a pencil note, or an ordinary pencil note again, and goes to it. */
  function setReplyTo(replyTo: PencilNote | null) {
    // Drawn at once, so that the field gets the focus within the tap; otherwise an iPhone shows no keyboard.
    flushSync(() => {
      onDraft({ ...draft, replyTo })
      setOnTop(0)
    })
    field.current?.focus()
  }

  const cards = pencilNotes.status === 'read' ? continuationCards(pencilNotes.notes) : [[]]
  const shown = cards[Math.min(onTop, cards.length - 1)]
  const isBack = onTop === 0

  return (
    <article className="card-face card-back ruled" aria-label={`Card #${card.number}, back`}>
      <h2 className="back-title">Card #{card.number}</h2>
      {isBack && (
        <ul className="date-stamps" aria-label="Date stamps">
          {card.dateStamps.map((s) => (
            <li key={s.label}>
              <span className="date-stamp-label">{s.label}</span>
              <span className="date-stamp-date">{s.date}</span>
            </li>
          ))}
        </ul>
      )}
      {isBack && (
        <form className="add-pencil-note" onSubmit={add}>
          <label htmlFor={fieldId}>{draft.replyTo ? `Reply to ${draft.replyTo.author}` : 'Add a pencil note'}</label>
          {draft.replyTo && (
            <div className="reply-to">
              <Description html={replyQuote(draft.replyTo)} loadAttachment={loadAttachment} className="description pencil-note-text" />
              <button type="button" className="pencil-note-action" disabled={saving} onClick={() => setReplyTo(null)}>
                Cancel reply
              </button>
            </div>
          )}
          <div className="add-pencil-note-row">
            <input
              ref={field}
              id={fieldId}
              className="field"
              type="text"
              autoComplete="off"
              placeholder="e.g. ask the neighbours first"
              value={draft.text}
              readOnly={saving}
              onChange={(e) => onDraft({ ...draft, text: e.target.value })}
            />
            <button type="submit" className="btn" disabled={saving || pencilNotes.status === 'reading'}>
              Add
            </button>
          </div>
        </form>
      )}
      <p className="back-heading">Pencil notes</p>
      {pencilNotes.status === 'reading' && <p className="back-status">Reading the pencil notes…</p>}
      {pencilNotes.status === 'failed' && <p className="back-status">The pencil notes couldn’t be read: {pencilNotes.reason}.</p>}
      {pencilNotes.status === 'read' && cards[0].length === 0 && <p className="pencil no-notes">no notes yet</p>}
      {shown.length > 0 && (
        <ol className="pencil-notes" aria-label="Pencil notes">
          {shown.map((n) => (
            <PencilNoteItem
              key={n.id}
              note={n}
              loadAttachment={loadAttachment}
              onReply={() => setReplyTo(n)}
              onToggleCrossedOut={() => toggleCrossedOut(n)}
              saving={saving}
            />
          ))}
        </ol>
      )}
      {cards.length > 1 && (
        <div className="continuation-nav">
          <button type="button" className="btn btn-small" aria-label="Previous continuation card" disabled={isBack} onClick={() => setOnTop((i) => i - 1)}>
            ‹
          </button>
          <span>
            Card {onTop + 1} of {cards.length}
          </span>
          <button type="button" className="btn btn-small" aria-label="Next continuation card" disabled={onTop >= cards.length - 1} onClick={() => setOnTop((i) => i + 1)}>
            ›
          </button>
        </div>
      )}
    </article>
  )
}

interface PencilNoteItemProps {
  note: PencilNote
  loadAttachment: LoadAttachment
  onReply(): void
  onToggleCrossedOut(): void
  saving: boolean
}

/**
 * One pencil note, handwritten, signed with its author and date; a long one collapses with "read more".
 * The user's own can be crossed out, those by others replied to: Vikunja lets only its author change a comment.
 */
function PencilNoteItem({ note, loadAttachment, onReply, onToggleCrossedOut, saving }: PencilNoteItemProps) {
  const long = isLongPencilNote(note.html)
  const [open, setOpen] = useState(false)
  return (
    <li className={long && !open ? 'pencil-note pencil-note-collapsed' : 'pencil-note'}>
      <Description html={note.html} loadAttachment={loadAttachment} className="description pencil-note-text" />
      <div className="pencil-note-foot">
        <span className="pencil-note-signature" data-testid="pencil-note-signature">
          {note.author}, {formatStampDate(note.created)}
        </span>
        {note.own ? (
          <button type="button" className="pencil-note-action" disabled={saving} onClick={onToggleCrossedOut}>
            {isCrossedOut(note.html) ? 'Uncross' : 'Cross out'}
          </button>
        ) : (
          <button type="button" className="pencil-note-action" disabled={saving} onClick={onReply}>
            Reply
          </button>
        )}
      </div>
      {long && (
        <button type="button" className="read-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'show less' : 'read more'}
        </button>
      )}
    </li>
  )
}
