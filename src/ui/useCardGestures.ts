import { useRef } from 'react'
import { TASK_ITEM } from '../catalogue/mapping'

/** A finger put down on these is theirs: it never swipes the card or turns it over. */
const CONTROLS = 'a, button, input, select, option, textarea, label, summary, [role="button"]'
/** A finger that moves less than this taps. */
const TAP_SLOP = 10
/** A drag has to go further than this to switch cards. */
const SWIPE_DISTANCE = 70
/** How many points of drag tilt the card by one degree. */
const DRAG_PER_DEGREE = 25

interface Drag {
  pointerId: number
  card: HTMLElement
  x: number
  y: number
  /** What the finger is doing; decided once it has moved further than a tap does. */
  going: 'nowhere yet' | 'sideways' | 'up or down'
}

interface Gestures {
  onTap(): void
  /** The card was swiped away: 1 to the next one (to the left), -1 to the previous one. */
  onSwipe(direction: 1 | -1): void
}

/**
 * Handlers for a card that is used with a finger: it follows a sideways drag and tilts, and a tap
 * turns it over. Scrolling up and down is the browser's (`touch-action` in the styles). The mouse
 * does neither.
 */
export function useCardGestures({ onTap, onSwipe }: Gestures) {
  const drag = useRef<Drag | null>(null)

  /** Ends the drag. The card's place goes back to the styles, which make it spring back. */
  function letGo() {
    if (drag.current) {
      drag.current.card.style.transform = ''
      drag.current.card.style.transition = ''
    }
    drag.current = null
  }

  return {
    onPointerDown(event: React.PointerEvent<HTMLElement>) {
      const secondFinger = event.pointerType === 'touch' && !event.isPrimary
      letGo()
      if (event.pointerType !== 'touch' || secondFinger || (event.target as Element).closest(CONTROLS)) return
      drag.current = { pointerId: event.pointerId, card: event.currentTarget, x: event.clientX, y: event.clientY, going: 'nowhere yet' }
    },
    onPointerMove(event: React.PointerEvent<HTMLElement>) {
      const now = drag.current
      if (now?.pointerId !== event.pointerId) return
      const dx = event.clientX - now.x
      const dy = event.clientY - now.y
      if (now.going === 'nowhere yet') {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < TAP_SLOP) return
        now.going = Math.abs(dx) > Math.abs(dy) ? 'sideways' : 'up or down'
        // The card keeps the finger even if what is under it is redrawn meanwhile. (jsdom has no pointer capture.)
        if (now.going === 'sideways') now.card.setPointerCapture?.(event.pointerId)
      }
      if (now.going !== 'sideways') return
      // Set straight on the card: drawing the cabinet again for every move would lag behind the finger.
      now.card.style.transition = 'none'
      now.card.style.transform = `translateX(${dx}px) rotate(${dx / DRAG_PER_DEGREE}deg)`
    },
    onPointerUp(event: React.PointerEvent<HTMLElement>) {
      const now = drag.current
      if (now?.pointerId !== event.pointerId) return
      letGo()
      const dx = event.clientX - now.x
      if (now.going === 'sideways') {
        if (Math.abs(dx) > SWIPE_DISTANCE) onSwipe(dx < 0 ? 1 : -1)
      } else if (now.going === 'nowhere yet' && !(event.target as Element).closest(TASK_ITEM)) {
        // A tap on a checklist item's text ticks it.
        onTap()
      }
    },
    onPointerCancel: letGo,
  }
}
