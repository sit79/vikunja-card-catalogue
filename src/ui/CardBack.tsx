import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { failureReason } from '../catalogue/failures'
import { continuationCards, formatStampDate, isLongPencilNote } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import type { Card, PencilNote } from '../catalogue/types'
import { isCrossedOut, replyQuote, typedPencilNote } from '../catalogue/vikunjaHtml'
import { Description } from './Description'
import { EditPencilNote } from './EditPencilNote'
import { Pile, usePile, type Place } from './Pile'
import { useCardGestures, type Direction, type Dragged, type Swiping } from './useCardGestures'
import { useKeepFocus } from './useKeepFocus'

interface Props {
  card: Card
  loadPencilNotes(cardId: number): Promise<PencilNote[]>
  loadAttachment: LoadAttachment
  /** Uncovers the next or previous card, and goes to it: past the last or first continuation card. */
  swiping: Swiping
  draft: PencilNoteDraft
  onDraft(draft: PencilNoteDraft): void
  /** Adds a pencil note, as HTML; resolves to whether Vikunja took it. */
  onAdd(html: string): Promise<boolean>
  /** Crosses out a pencil note or uncrosses it. */
  onToggleCrossedOut(note: PencilNote): void
  /** The user's own pencil note that is in the typewriter, if any. */
  editing: PencilNote | null
  /** Puts a pencil note in the typewriter, or takes it out again (null). */
  onEditing(note: PencilNote | null): void
  /** Saves an edited pencil note (null: nothing was typed); resolves to whether it now says so. */
  onSaveEdited(note: PencilNote, typed: string | null): Promise<boolean>
  /** Goes up whenever a pencil note was saved or everything was read again: they are read again. */
  saves: number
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

type PencilNotes = { status: 'reading' } | { status: 'failed'; reason: string } | { status: 'read'; notes: PencilNote[]; saves: number }

/** One of the cards of the back: 0 is the back itself, then its continuation cards. */
interface ContinuationCard {
  number: number
  notes: PencilNote[]
}

/**
 * The back of the card: "Card #index", its date stamps and every pencil note, newest first. Pencil
 * notes that don't fit go on continuation cards stapled behind it, turned with ‹ › ("Card 2 of 3").
 */
export function CardBack({ card, loadPencilNotes, loadAttachment, swiping, draft, onDraft, onAdd, onToggleCrossedOut, editing, onEditing, onSaveEdited, saves, saving }: Props) {
  const [pencilNotes, setPencilNotes] = useState<PencilNotes>({ status: 'reading' })
  // Which card of the back was turned to: 0 is the back itself, then its continuation cards.
  const [turnedTo, setTurnedTo] = useState(0)

  const fieldId = useId()
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    loadPencilNotes(card.id).then(
      (notes) => live && setPencilNotes({ status: 'read', notes, saves }),
      (error: unknown) => live && setPencilNotes({ status: 'failed', reason: failureReason(error) }),
    )
    return () => {
      live = false
    }
  }, [card.id, loadPencilNotes, saves])

  async function add(event: React.FormEvent) {
    event.preventDefault()
    const html = typedPencilNote(draft.text)
    if (!html || saving) return
    if (await onAdd(draft.replyTo ? replyQuote(draft.replyTo) + html : html)) onDraft(NO_DRAFT)
  }

  /** Makes the field a reply to a pencil note, or an ordinary pencil note again, and goes to it. */
  function setReplyTo(replyTo: PencilNote | null) {
    // Drawn at once, so that the field gets the focus within the tap; otherwise an iPhone shows no keyboard.
    flushSync(() => {
      onDraft({ ...draft, replyTo })
      setTurnedTo(0)
    })
    field.current?.focus()
  }

  const cards = pencilNotes.status === 'read' ? continuationCards(pencilNotes.notes) : [[]]
  // An edited pencil note can need fewer continuation cards than before.
  const onTop = Math.min(turnedTo, cards.length - 1)
  const continuationCard = (number: number) => (number in cards ? { number, notes: cards[number] } : null)
  const pile = usePile<ContinuationCard>({
    top: { number: onTop, notes: cards[onTop] },
    neighbour: (direction) => continuationCard(onTop + direction),
    idOf: (c) => c.number,
    covered: editing !== null,
  })
  // A swipe turns to the next or previous continuation card; where there is none, it goes to the next or previous card.
  const gestures = useCardGestures({
    onUncover(direction: Direction | null) {
      const here = direction !== null && continuationCard(onTop + direction) !== null
      pile.uncover(here ? direction : null)
      swiping.onUncover(here ? null : direction)
    },
    onLetBack() {
      pile.letBack()
      swiping.onLetBack()
    },
    onSwipe(direction: Direction, dragged: Dragged) {
      if (!continuationCard(onTop + direction)) return swiping.onSwipe(direction, dragged)
      // The pencil notes may have been read during the drag: then the next card was still behind.
      swiping.onUncover(null)
      pile.go(direction, dragged)
      setTurnedTo(onTop + direction)
    },
  })

  const face = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!face.current) return
    // Each continuation card opens at its top, however far the one before was scrolled.
    face.current.scrollTop = 0
    // A continuation card that is moving away takes the focus along, unless the one on view gets it.
    if (document.activeElement?.closest('[inert]')?.parentElement?.contains(face.current)) face.current.focus({ preventScroll: true })
    // At either end the button just pressed stops working and would lose the focus; the one that turns back takes it.
    const pressed = document.activeElement
    if (pressed?.matches('.continuation-nav button:disabled') && face.current.contains(pressed)) {
      face.current.querySelector<HTMLElement>('.continuation-nav button:enabled')?.focus({ preventScroll: true })
    }
  }, [onTop])

  // After a save, the pencil notes on screen are out of date until they are read again.
  const outOfDate = pencilNotes.status === 'read' && pencilNotes.saves !== saves
  useKeepFocus(face, saving || outOfDate)

  // Drawn from here, so that the back is still at the same continuation card afterwards.
  if (editing) {
    return <EditPencilNote card={card} note={editing} loadAttachment={loadAttachment} onSave={onSaveEdited} onClose={() => onEditing(null)} saving={saving} />
  }

  return <Pile pile={pile}>{drawContinuationCard}</Pile>

  /** The back itself or one of its continuation cards. */
  function drawContinuationCard({ number, notes: shown }: ContinuationCard, place: Place) {
    const isBack = number === 0
    const onView = place === 'on view'
    return (
      <article ref={onView ? face : undefined} className="card-face card-back ruled" aria-label={`Card #${card.number}, back`} tabIndex={-1} {...(onView ? gestures : {})}>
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
          <form className="add-pencil-note" onSubmit={(event) => void add(event)}>
            <label htmlFor={`${fieldId}-${number}`}>{draft.replyTo ? `Reply to ${draft.replyTo.author}` : 'Add a pencil note'}</label>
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
                ref={onView ? field : undefined}
                id={`${fieldId}-${number}`}
                className="field"
                type="text"
                autoComplete="off"
                placeholder="e.g. ask the neighbours first"
                value={draft.text}
                readOnly={saving}
                onChange={(e) => onDraft({ ...draft, text: e.target.value })}
              />
              <button type="submit" className="btn" disabled={saving}>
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
                onEdit={() => onEditing(n)}
                onToggleCrossedOut={() => onToggleCrossedOut(n)}
                waiting={saving || outOfDate}
              />
            ))}
          </ol>
        )}
        {cards.length > 1 && (
          <div className="continuation-nav">
            <button type="button" className="btn btn-small" aria-label="Previous continuation card" disabled={isBack} onClick={() => setTurnedTo(number - 1)}>
              ‹
            </button>
            <span>
              Card {number + 1} of {cards.length}
            </span>
            <button type="button" className="btn btn-small" aria-label="Next continuation card" disabled={number >= cards.length - 1} onClick={() => setTurnedTo(number + 1)}>
              ›
            </button>
          </div>
        )}
      </article>
    )
  }
}

interface PencilNoteItemProps {
  note: PencilNote
  loadAttachment: LoadAttachment
  onReply(): void
  onEdit(): void
  onToggleCrossedOut(): void
  /** A change is on its way, or the pencil notes are being read again: the buttons wait. */
  waiting: boolean
}

/**
 * One pencil note, handwritten, signed with its author and date; a long one collapses with "read more".
 * The user's own can be edited and crossed out, those by others replied to: Vikunja lets only its author change a comment.
 */
function PencilNoteItem({ note, loadAttachment, onReply, onEdit, onToggleCrossedOut, waiting }: PencilNoteItemProps) {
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
          <>
            <button type="button" className="pencil-note-action" disabled={waiting} onClick={onEdit}>
              Edit
            </button>
            <button type="button" className="pencil-note-action" disabled={waiting} onClick={onToggleCrossedOut}>
              {isCrossedOut(note.html) ? 'Uncross' : 'Cross out'}
            </button>
          </>
        ) : (
          <button type="button" className="pencil-note-action" disabled={waiting} onClick={onReply}>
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
