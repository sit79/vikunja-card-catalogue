import { useRef } from 'react'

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

/** Where a swipe goes: 1 to the next card (the finger went left), -1 to the previous one. */
export type Direction = 1 | -1

interface Gestures {
  /** The card was tapped, on this part of it. */
  onTap(target: Element): void
  onSwipe(direction: Direction): void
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
      const current = drag.current
      if (current?.pointerId !== event.pointerId) return
      const dx = event.clientX - current.x
      const dy = event.clientY - current.y
      if (current.going === 'nowhere yet') {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < TAP_SLOP) return
        current.going = Math.abs(dx) > Math.abs(dy) ? 'sideways' : 'up or down'
        // The card keeps the finger even if what is under it is redrawn meanwhile. (jsdom has no pointer capture.)
        if (current.going === 'sideways') current.card.setPointerCapture?.(event.pointerId)
      }
      if (current.going !== 'sideways') return
      // Set straight on the card: drawing the cabinet again for every move would lag behind the finger.
      current.card.style.transition = 'none'
      current.card.style.transform = `translateX(${dx}px) rotate(${dx / DRAG_PER_DEGREE}deg)`
    },
    onPointerUp(event: React.PointerEvent<HTMLElement>) {
      const current = drag.current
      if (current?.pointerId !== event.pointerId) return
      letGo()
      const dx = event.clientX - current.x
      if (current.going === 'sideways') {
        if (Math.abs(dx) > SWIPE_DISTANCE) onSwipe(dx < 0 ? 1 : -1)
      } else if (current.going === 'nowhere yet') {
        onTap(event.target as Element)
      }
    },
    onPointerCancel: letGo,
  }
}
