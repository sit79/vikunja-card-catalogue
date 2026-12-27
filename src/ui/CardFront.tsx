import { useId } from 'react'
import { PRIORITY_NAMES, titleParts } from '../catalogue/mapping'
import type { Card, RelatedCard } from '../catalogue/types'
import type { LoadAttachment } from '../catalogue/store'
import { Description } from './Description'
import { PencilAsterisk } from './PencilAsterisk'
import { SeeAlso } from './SeeAlso'
import { SignalClip } from './SignalClip'
import { useCardGestures, type Swiping } from './useCardGestures'

interface Props {
  card: Card
  loadAttachment: LoadAttachment
  /** Uncovers the next or previous card, and goes to it. */
  swiping: Swiping
  onLookUp(related: RelatedCard): void
  onSetPriority(value: number): void
  onToggleItem(index: number, text: string): void
  /** A change is on its way to Vikunja: the controls wait. */
  saving: boolean
}

/**
 * The front of a catalogue card. The card is a frame that holds the signal clip, the drawer's stamp
 * and the rod hole; the typed text scrolls inside it when it is long, under a DO NOW stamp that stays in view.
 */
export function CardFront({ card, loadAttachment, swiping, onLookUp, onSetPriority, onToggleItem, saving }: Props) {
  const gestures = useCardGestures(swiping)
  // Not made from the card: while it leaves, it can already be back on view.
  const priorityId = useId()
  return (
    <article className="card-face card-front" aria-label={`Card #${card.number}`} tabIndex={-1} {...gestures}>
      <SignalClip priority={card.priority} className="signal-clip" />
      {/* Can take the focus, so that the keyboard can scroll a long text. */}
      <div className="card-text ruled" role="group" aria-label="Card text" tabIndex={0}>
        <div className="card-head">
          <div className="card-top">
            <p className="call-number">{card.callNumber}<PencilAsterisk card={card} /></p>
            <div className="priority">
              <label htmlFor={priorityId}>Priority</label>
              <span className="priority-frame">
                <select
                  id={priorityId}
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
      <div data-testid="stamp" className={card.withdrawn ? 'stamp stamp-withdrawn' : 'stamp'}>
        <span>{card.stamp.word}</span>
        <br />
        <span>{card.stamp.date}</span>
      </div>
      <div className="rod-hole" aria-hidden="true" />
    </article>
  )
}

/** The card an empty drawer shows, or one without any of the found cards while only those are shown. */
export function EmptyCard({ drawerName, filtered }: { drawerName: string; filtered: boolean }) {
  return (
    <div className="card-face ruled empty-card" tabIndex={-1}>
      <p className="empty-drawer-name">{drawerName}</p>
      <p>{filtered ? 'No card found in this drawer.' : 'This drawer is empty.'}</p>
      {!filtered && <p className="pencil empty-note">nothing filed here yet</p>}
    </div>
  )
}
