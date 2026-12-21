import type { Card } from '../catalogue/types'
import { Description } from './Description'

interface Props {
  card: Card
  loadAttachment(taskId: number, attachmentId: number): Promise<Blob>
}

/**
 * The front of a catalogue card. The card is a frame that holds the signal clip, the stamps,
 * the pencil note and the rod hole; the typed text scrolls inside it when it is long.
 */
export function CardFront({ card, loadAttachment }: Props) {
  return (
    <article className="card-face card-front" aria-label={`Card #${card.number}`}>
      {card.priority.clip && <SignalClip name={card.priority.name} colour={card.priority.clip} className="signal-clip" />}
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

/** The coloured clip on a High, Urgent or DO NOW card, and on its tab. */
export function SignalClip({ name, colour, className }: { name: string; colour: string; className: string }) {
  return <span role="img" aria-label={`Signal clip: ${name}`} className={className} style={{ background: colour }} />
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
