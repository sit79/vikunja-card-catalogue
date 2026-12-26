import { Fragment } from 'react'
import { titleParts } from '../catalogue/mapping'
import type { RelatedCard } from '../catalogue/types'

/** The see-also under the call number: the related cards by number, each of which looks that card up. Without any, the line stays empty. */
export function SeeAlso({ cards, onLookUp, saving }: {
  cards: RelatedCard[]
  onLookUp(related: RelatedCard): void
  /** A change is on its way to Vikunja: the numbers wait. */
  saving: boolean
}) {
  if (!cards.length) return <p className="see-also" />
  return (
    <p className="see-also" role="group" aria-label="See also">
      Cf.{' '}
      {cards.map((card, i) => {
        const says = `${card.name}: ${titleParts(card.title).words}`
        return (
          <Fragment key={card.id}>
            {i > 0 && ', '}
            <button type="button" className="related" aria-label={says} title={says} disabled={saving} onClick={() => onLookUp(card)}>
              {/* On its own, to lie above the touch areas of the numbers beside it. */}
              <span>{card.printed}</span>
            </button>
          </Fragment>
        )
      })}
      .
    </p>
  )
}
