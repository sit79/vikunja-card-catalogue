import { useEffect, useState } from 'react'
import { continuationCards, failureReason, formatStampDate, isLongPencilNote } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import type { Card, PencilNote } from '../catalogue/types'
import { Description } from './Description'

interface Props {
  card: Card
  loadPencilNotes(cardId: number): Promise<PencilNote[]>
  loadAttachment: LoadAttachment
}

type PencilNotes = { status: 'reading' } | { status: 'failed'; reason: string } | { status: 'read'; cards: PencilNote[][] }

/**
 * The back of the card: "Card #index", its date stamps and every pencil note, newest first. Pencil
 * notes that don't fit go on continuation cards stapled behind it, turned with ‹ › ("Card 2 of 3").
 */
export function CardBack({ card, loadPencilNotes, loadAttachment }: Props) {
  const [pencilNotes, setPencilNotes] = useState<PencilNotes>({ status: 'reading' })
  // Which card of the back is on top: 0 is the back itself, then its continuation cards.
  const [onTop, setOnTop] = useState(0)

  useEffect(() => {
    let live = true
    loadPencilNotes(card.id).then(
      (notes) => live && setPencilNotes({ status: 'read', cards: continuationCards(notes) }),
      (error: unknown) => live && setPencilNotes({ status: 'failed', reason: failureReason(error) }),
    )
    return () => {
      live = false
    }
  }, [card.id, loadPencilNotes])

  const cards = pencilNotes.status === 'read' ? pencilNotes.cards : [[]]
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
      <p className="back-heading">Pencil notes</p>
      {pencilNotes.status === 'reading' && <p className="back-status">Reading the pencil notes…</p>}
      {pencilNotes.status === 'failed' && <p className="back-status">The pencil notes couldn’t be read: {pencilNotes.reason}.</p>}
      {pencilNotes.status === 'read' && cards[0].length === 0 && <p className="pencil no-notes">no notes yet</p>}
      {shown.length > 0 && (
        <ol className="pencil-notes" aria-label="Pencil notes">
          {shown.map((n) => (
            <PencilNoteItem key={n.id} note={n} loadAttachment={loadAttachment} />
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

/** One pencil note, handwritten, signed with its author and date; a long one collapses with "read more". */
function PencilNoteItem({ note, loadAttachment }: { note: PencilNote; loadAttachment: LoadAttachment }) {
  const long = isLongPencilNote(note.html)
  const [open, setOpen] = useState(false)
  return (
    <li className={long && !open ? 'pencil-note pencil-note-collapsed' : 'pencil-note'}>
      <Description html={note.html} loadAttachment={loadAttachment} className="description pencil-note-text" />
      <span className="pencil-note-signature" data-testid="pencil-note-signature">
        {note.author}, {formatStampDate(note.created)}
      </span>
      {long && (
        <button type="button" className="read-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'show less' : 'read more'}
        </button>
      )}
    </li>
  )
}
