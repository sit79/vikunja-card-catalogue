import { useRef } from 'react'
import { hasSelectedText } from './hasSelectedText'

/** A finger put down on these is theirs: it never swipes the card. */
const CONTROLS = 'a, button, input, select, option, textarea, label, summary, [role="button"]'
/** A finger that moves less than this isn't going anywhere yet. */
export const SLOP = 10
/** A drag has to go further than this to switch cards. */
const SWIPE_DISTANCE = 70
/** How many points of drag tilt the card by one degree. */
export const DRAG_PER_DEGREE = 25

interface Drag {
  pointerId: number
  card: HTMLElement
  x: number
  y: number
  /** How far the card has been dragged. */
  dx: number
  /** What the finger is doing; decided once it has moved further than the slop. */
  going: 'nowhere yet' | 'sideways' | 'up or down'
  /** The way the card behind was last asked for. */
  uncovering: Direction | null
}

/** Where a swipe goes: 1 to the next card (the finger went left), -1 to the previous one. */
export type Direction = 1 | -1

/** How far a card was dragged when it was let go: in points, and as a share of its width (0 to 1). */
export interface Dragged {
  x: number
  share: number
}

export interface Swiping {
  /** The drag starts to uncover the next or previous card, or changes over to the other one; null: it uncovers neither. */
  onUncover(direction: Direction | null): void
  /** The card was let go without a swipe and springs back. */
  onLetBack(): void
  onSwipe(direction: Direction, dragged: Dragged): void
}

const directionOf = (dx: number): Direction => (dx < 0 ? 1 : -1)
const pileOf = (card: HTMLElement) => card.closest<HTMLElement>('.card-stack')
/** The share of its width a card has been dragged. (In jsdom it has no width.) */
const shareOf = (card: HTMLElement, dx: number) => (card.offsetWidth ? Math.min(Math.abs(dx) / card.offsetWidth, 1) : 0)

/**
 * Handlers for a card that is used with a finger: it follows a sideways drag and tilts, and the card
 * behind straightens by `--away`, the share of the way the card on view has gone. Scrolling up
 * and down is the browser's (`touch-action` in the styles), or pulls the page down (`usePull`), and so is a drag while text on the card is
 * selected: it changes the selection. The mouse doesn't swipe.
 */
export function useCardGestures({ onUncover, onLetBack, onSwipe }: Swiping) {
  const drag = useRef<Drag | null>(null)

  /** Ends the drag. The card's place goes back to the styles, which make it spring back. */
  function letGo() {
    if (drag.current) {
      drag.current.card.style.transform = ''
      drag.current.card.style.transition = ''
      pileOf(drag.current.card)?.style.removeProperty('--away')
    }
    drag.current = null
  }

  /** Ends a drag that was no swipe. */
  function letBack() {
    const current = drag.current
    letGo()
    if (!current?.uncovering) return
    // Dragged back to its place, it has no way left to spring back.
    if (current.dx === 0) onUncover(null)
    else onLetBack()
  }

  return {
    onPointerDown(event: React.PointerEvent<HTMLElement>) {
      const secondFinger = event.pointerType === 'touch' && !event.isPrimary
      letBack()
      if (event.pointerType !== 'touch' || secondFinger || (event.target as Element).closest(CONTROLS)) return
      drag.current = { pointerId: event.pointerId, card: event.currentTarget, x: event.clientX, y: event.clientY, dx: 0, going: 'nowhere yet', uncovering: null }
    },
    onPointerMove(event: React.PointerEvent<HTMLElement>) {
      const current = drag.current
      if (current?.pointerId !== event.pointerId) return
      const dx = event.clientX - current.x
      const dy = event.clientY - current.y
      if (current.going === 'nowhere yet') {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) return
        // A long press selected text, now or before: the finger is at the selection.
        if (hasSelectedText(current.card)) return letGo()
        current.going = Math.abs(dx) > Math.abs(dy) ? 'sideways' : 'up or down'
        // The card keeps the finger even if what is under it is redrawn meanwhile. (jsdom has no pointer capture.)
        if (current.going === 'sideways') current.card.setPointerCapture?.(event.pointerId)
      }
      if (current.going !== 'sideways') return
      current.dx = dx
      // Set straight on the card: drawing the cabinet again for every move would lag behind the finger.
      current.card.style.transition = 'none'
      current.card.style.transform = `translateX(${dx}px) rotate(${dx / DRAG_PER_DEGREE}deg)`
      pileOf(current.card)?.style.setProperty('--away', String(shareOf(current.card, dx)))
      const direction = directionOf(dx)
      if (dx === 0 || direction === current.uncovering) return
      current.uncovering = direction
      onUncover(direction)
    },
    onPointerUp(event: React.PointerEvent<HTMLElement>) {
      const current = drag.current
      if (current?.pointerId !== event.pointerId) return
      const dx = event.clientX - current.x
      if (current.going !== 'sideways' || Math.abs(dx) <= SWIPE_DISTANCE) return letBack()
      const share = shareOf(current.card, dx)
      letGo()
      onSwipe(directionOf(dx), { x: dx, share })
    },
    onPointerCancel: letBack,
  }
}
