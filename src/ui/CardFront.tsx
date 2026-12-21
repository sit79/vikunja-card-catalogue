import type { Card } from '../catalogue/types'

/** The front of a catalogue card: call number, card number, title and stamp. */
export function CardFront({ card }: { card: Card }) {
  const withdrawn = card.stamp.word === 'Withdrawn'
  return (
    <article className="card-face ruled" aria-label={`Card #${card.number}`}>
      <div className="card-top">
        <p className="call-number">{card.callNumber}</p>
        <p className="card-number">#{card.number}</p>
      </div>
      <p className="card-title">{card.title}</p>
      <div data-testid="stamp" className={withdrawn ? 'stamp stamp-withdrawn' : 'stamp'}>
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
