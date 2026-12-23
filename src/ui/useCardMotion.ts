import { useState } from 'react'
import type { Card, Drawer } from '../catalogue/types'

/** The side a card slides in from. */
type Side = 'from-right' | 'from-left'
/** How the card on view is moving, if it is: being turned over, or sliding in. The names are classes in the styles. */
type Moving = 'turning' | Side | null

/**
 * Decides how the card on view moves. When another card comes on view it slides in: from the left
 * when the user went back in the drawer, otherwise from the right. It flips only when it is turned over.
 */
export function useCardMotion(drawer: Drawer | null, card: Card | null) {
  const [moving, setMoving] = useState<Moving>(null)
  // The side the next card to come on view slides in from.
  const [side, setSide] = useState<Side>('from-right')
  // What lies on the desk: a card, or an empty drawer's card. When something else does, it slides in; the first is simply there.
  const onDesk = card ? `card ${card.id}` : drawer ? `drawer ${drawer.id}` : null
  const [wasOnDesk, setWasOnDesk] = useState(onDesk)
  if (onDesk && onDesk !== wasOnDesk) {
    setWasOnDesk(onDesk)
    setMoving(side)
    setSide('from-right')
  }
  return {
    moving,
    turning: () => setMoving('turning'),
    /** The animation is over, or something else takes the card's place. */
    stop: () => setMoving(null),
    /** The user goes back in the drawer. */
    goingBack() {
      // A drawer's only card stays where it is, so it must not decide the side for whatever comes next.
      if (drawer && drawer.cards.length > 1) setSide('from-left')
    },
  }
}
