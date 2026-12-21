import type { Card } from '../catalogue/types'
import type { LoadAttachment } from '../catalogue/store'
import { Description } from './Description'
import { SignalClip } from './SignalClip'

interface Props {
  card: Card
  loadAttachment: LoadAttachment
}

/**
 * The front of a catalogue card. The card is a frame that holds the signal clip, the stamps,
 * the pencil note and the rod hole; the typed text scrolls inside it when it is long.
 */
export function CardFront({ card, loadAttachment }: Props) {
  return (
    <article className="card-face card-front" aria-label={`Card #${card.number}`}>
      <SignalClip priority={card.priority} className="signal-clip" />
      <div className="card-text ruled">
        <div className="card-top">
          <p className="call-number">{card.callNumber}</p>
          <p className="card-number">#{card.number}</p>
        </div>
        <p className="card-title">{card.title}</p>
        <p className="imprint">{card.imprint}</p>
        <Description html={card.description} loadAttachment={loadAttachment} />
        <p className="tracings">{card.tracings}</p>
      </div>
      {card.priority.doNow && <div className="stamp-do-now">DO NOW</div>}
      {card.pencilNote && (
        <p className="pencil front-note" data-testid="pencil-note">
          {card.pencilNote}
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
    <div className="card-face ruled empty-card">
      <p className="empty-drawer-name">{drawerName}</p>
      <p>This drawer is empty.</p>
      <p className="pencil empty-note">nothing filed here yet</p>
    </div>
  )
}
