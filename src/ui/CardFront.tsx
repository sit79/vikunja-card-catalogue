import { PRIORITY_NAMES, titleParts } from '../catalogue/mapping'
import type { Card, RelatedCard } from '../catalogue/types'
import type { LoadAttachment } from '../catalogue/store'
import { Description } from './Description'
import { SeeAlso } from './SeeAlso'
import { SignalClip } from './SignalClip'
import { useCardGestures, type Direction } from './useCardGestures'

interface Props {
  card: Card
  loadAttachment: LoadAttachment
  /** Goes to the next or previous card. */
  onSwipe(direction: Direction): void
  onLookUp(related: RelatedCard): void
  onSetPriority(value: number): void
  onToggleItem(index: number, text: string): void
  /** A change is on its way to Vikunja: the controls wait. */
  saving: boolean
}

/**
 * The front of a catalogue card. The card is a frame that holds the signal clip, the drawer's stamp,
 * the pencil note and the rod hole; the typed text scrolls inside it when it is long, under a DO NOW stamp that stays in view.
 */
export function CardFront({ card, loadAttachment, onSwipe, onLookUp, onSetPriority, onToggleItem, saving }: Props) {
  const gestures = useCardGestures({ onSwipe })
  return (
    <article className="card-face card-front" aria-label={`Card #${card.number}`} tabIndex={-1} {...gestures}>
      <SignalClip priority={card.priority} className="signal-clip" />
      {/* Can take the focus, so that the keyboard can scroll a long text. */}
      <div className="card-text ruled" role="group" aria-label="Card text" tabIndex={0}>
        <div className="card-head">
          <div className="card-top">
            <p className="call-number">{card.callNumber}</p>
            <div className="priority">
              <label htmlFor={`priority-${card.id}`}>Priority</label>
              <span className="priority-frame">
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
              </span>
            </div>
            <p className="card-number">#{card.number}</p>
          </div>
          <SeeAlso cards={card.seeAlso} onLookUp={onLookUp} saving={saving} />
        </div>
        {card.priority.doNow && (
          <div className="stamp-do-now-place">
            <div className="stamp-do-now">DO NOW</div>
          </div>
        )}
        <p className="card-title">{titleParts(card.title).words}</p>
        <p className="imprint">{card.imprint}</p>
        <Description html={card.description} loadAttachment={loadAttachment} onToggleItem={onToggleItem} saving={saving} />
      </div>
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
