import { useEffect, useState } from 'react'
import { failureReason, formatStampDate, isLongNote, notePages } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import type { Card } from '../catalogue/types'
import type { Comment } from '../vikunja/types'
import { Description } from './Description'

interface Props {
  card: Card
  loadNotes(cardId: number): Promise<Comment[]>
  loadAttachment: LoadAttachment
}

type Notes = { status: 'reading' } | { status: 'failed'; reason: string } | { status: 'read'; pages: Comment[][] }

/**
 * The back of the card: "Card #index", its date stamps and every pencil note, newest first. Notes
 * that don't fit go on continuation cards stapled behind it, turned with ‹ › ("Card 2 of 3").
 */
export function CardBack({ card, loadNotes, loadAttachment }: Props) {
  const [notes, setNotes] = useState<Notes>({ status: 'reading' })
  const [page, setPage] = useState(0)

  useEffect(() => {
    let live = true
    loadNotes(card.id).then(
      (comments) => live && setNotes({ status: 'read', pages: notePages(comments) }),
      (error: unknown) => live && setNotes({ status: 'failed', reason: failureReason(error) }),
    )
    return () => {
      live = false
    }
  }, [card.id, loadNotes])

  const pages = notes.status === 'read' ? notes.pages : [[]]
  const shown = pages[Math.min(page, pages.length - 1)]
  const first = page === 0

  return (
    <article className="card-face card-back ruled" aria-label={`Card #${card.number}, back`}>
      <h2 className="back-title">Card #{card.number}</h2>
      {first ? (
        <ul className="date-stamps" aria-label="Date stamps">
          {card.dateStamps.map((s) => (
            <li key={s.label}>
              <span className="date-stamp-label">{s.label}</span>
              <span className="date-stamp-date">{s.date}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="back-heading">Pencil notes</p>
      {notes.status === 'reading' && <p className="back-status">Reading the pencil notes…</p>}
      {notes.status === 'failed' && <p className="back-status">The pencil notes couldn’t be read: {notes.reason}.</p>}
      {notes.status === 'read' && pages[0].length === 0 && <p className="pencil no-notes">no notes yet</p>}
      {shown.length > 0 && (
        <ol className="notes" aria-label="Pencil notes">
          {shown.map((n) => (
            <Note key={n.id} note={n} loadAttachment={loadAttachment} />
          ))}
        </ol>
      )}
      {pages.length > 1 && (
        <div className="continuation-nav">
          <button type="button" className="btn btn-small" aria-label="Previous continuation card" disabled={first} onClick={() => setPage((p) => p - 1)}>
            ‹
          </button>
          <span>
            Card {page + 1} of {pages.length}
          </span>
          <button type="button" className="btn btn-small" aria-label="Next continuation card" disabled={page >= pages.length - 1} onClick={() => setPage((p) => p + 1)}>
            ›
          </button>
        </div>
      )}
    </article>
  )
}

/** One pencil note, handwritten, with its date; a long note collapses with "read more". */
function Note({ note, loadAttachment }: { note: Comment; loadAttachment: LoadAttachment }) {
  const long = isLongNote(note.comment)
  const [open, setOpen] = useState(false)
  return (
    <li className={long && !open ? 'note note-collapsed' : 'note'}>
      <Description html={note.comment} loadAttachment={loadAttachment} className="description note-text" />
      <span className="note-date" data-testid="note-date">
        {formatStampDate(note.created)}
      </span>
      {long && (
        <button type="button" className="read-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'show less' : 'read more'}
        </button>
      )}
    </li>
  )
}
