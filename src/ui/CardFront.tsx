import { PRIORITY_NAMES, TASK_ITEM } from '../catalogue/mapping'
import type { Card } from '../catalogue/types'
import type { LoadAttachment } from '../catalogue/store'
import { Description } from './Description'
import { SignalClip } from './SignalClip'
import { useCardGestures, type Direction } from './useCardGestures'

interface Props {
  card: Card
  loadAttachment: LoadAttachment
  /** Turns the card over. */
  onTap(): void
  /** Goes to the next or previous card. */
  onSwipe(direction: Direction): void
  onSetPriority(value: number): void
  onToggleItem(index: number, text: string): void
  /** A change is on its way to Vikunja: the controls wait. */
  saving: boolean
}

/**
 * The front of a catalogue card. The card is a frame that holds the signal clip, the stamps,
 * the pencil note and the rod hole; the typed text scrolls inside it when it is long.
 */
export function CardFront({ card, loadAttachment, onTap, onSwipe, onSetPriority, onToggleItem, saving }: Props) {
  const gestures = useCardGestures({
    // A tap on a checklist item's text ticks it.
    onTap: (target) => !target.closest(TASK_ITEM) && onTap(),
    onSwipe,
  })
  return (
    <article className="card-face card-front" aria-label={`Card #${card.number}`} tabIndex={-1} {...gestures}>
      <SignalClip priority={card.priority} className="signal-clip" />
      {/* Can take the focus, so that the keyboard can scroll a long text. */}
      <div className="card-text ruled" role="group" aria-label="Card text" tabIndex={0}>
        <div className="card-top">
          <p className="call-number">{card.callNumber}</p>
          <div className="priority">
            <label htmlFor={`priority-${card.id}`}>Priority</label>
            <select
              id={`priority-${card.id}`}
              className="priority-select"
              value={card.priority.value}
              disabled={saving}
              onChange={(e) => onSetPriority(Number(e.target.value))}
            >
              {PRIORITY_NAMES.map((name, value) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <p className="card-number">#{card.number}</p>
        </div>
        <p className="card-title">{card.title}</p>
        <p className="imprint">{card.imprint}</p>
        <Description html={card.description} loadAttachment={loadAttachment} onToggleItem={onToggleItem} saving={saving} />
        <p className="tracings">{card.tracings}</p>
      </div>
      {card.priority.doNow && <div className="stamp-do-now">DO NOW</div>}
      {card.pencilNote && (
        <p className="pencil front-note" data-testid="pencil-note">
          {card.pencilNote.crossedOut ? <s>{card.pencilNote.text}</s> : card.pencilNote.text}
        </p>
      )}
      <div data-testid="stamp" className={card.withdrawn ? 'stamp stamp-withdrawn' : 'stamp'}>
        <span>{card.stamp.word}</span>
        <br />
        <span>{card.stamp.date}</span>
      </div>
      <div className="rod-hole" aria-hidden="true" />
    </article>
  )
}

/** The card an empty drawer shows. */
export function EmptyCard({ drawerName }: { drawerName: string }) {
  return (
    <div className="card-face ruled empty-card" tabIndex={-1}>
      <p className="empty-drawer-name">{drawerName}</p>
      <p>This drawer is empty.</p>
      <p className="pencil empty-note">nothing filed here yet</p>
    </div>
  )
}
