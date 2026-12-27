import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { hasSelectedText } from './hasSelectedText'
import { SLOP } from './useCardGestures'

/** The page has to come down this far for letting go to count. */
const FAR_ENOUGH = 64
/** The page resists: however long the finger's way, it never comes down further than this. */
const FURTHEST = 200
const resisted = (way: number) => (way * FURTHEST) / (way + FURTHEST)

/** Where a finger never pulls: the bottom bar, and the knob on its own. */
const NOT_HERE = '.bottom-bar, .knob-alone'
const TEXT_FIELD = 'input:not([type="checkbox"]), textarea, [contenteditable="true"]'

/** How far the page is pulled down: far enough for letting go to count, or not yet; null: it isn't. */
export type Pulled = 'not far enough' | 'far enough' | null

interface Finger {
  x: number
  y: number
  pulling: boolean
}

/** Whether something under the finger is scrolled down: then the finger scrolls it back up first. */
function isScrolledDown(from: Element, page: Element) {
  for (let e: Element | null = from; e && e !== page; e = e.parentElement) if (e.scrollTop > 0) return true
  return false
}

/**
 * Lets the user pull the whole page down with a finger and calls `onPull` when it is let go far enough
 * down. How far it has come is `--pulled` on the page, which the styles move it by; `useCardGestures`
 * decides by the same rule whether a finger goes sideways, so a card is never swiped and pulled at once.
 */
export function usePull(page: RefObject<HTMLElement | null>, enabled: boolean, onPull: () => void): Pulled {
  const [pulled, setPulled] = useState<Pulled>(null)
  const latest = useRef({ enabled, onPull })
  useLayoutEffect(() => {
    latest.current = { enabled, onPull }
  })

  useEffect(() => {
    const element = page.current!
    let finger: Finger | null = null
    let farEnough = false

    function letBack() {
      finger = null
      farEnough = false
      element.style.removeProperty('--pulled')
      setPulled(null)
    }

    function onStart(event: TouchEvent) {
      const target = event.target as Element
      letBack()
      if (!latest.current.enabled || event.touches.length !== 1) return
      // With the on-screen keyboard open, a finger moves the page over it.
      if (target.closest(NOT_HERE) || isScrolledDown(target, element) || document.activeElement?.matches(TEXT_FIELD)) return
      finger = { x: event.touches[0].clientX, y: event.touches[0].clientY, pulling: false }
    }

    function onMove(event: TouchEvent) {
      if (!finger) return
      if (!latest.current.enabled) return letBack()
      const dx = event.touches[0].clientX - finger.x
      const dy = event.touches[0].clientY - finger.y
      if (!finger.pulling) {
        const undecided = Math.max(Math.abs(dx), Math.abs(dy)) < SLOP
        // Upwards it is the browser's, sideways the card's; a long press selected text, and the finger is at the selection.
        const down = dy > Math.abs(dx) && !hasSelectedText(element)
        if (!undecided && !down) finger = null
        // From the first move on, or the browser starts to scroll and keeps the finger.
        if (down && event.cancelable) event.preventDefault()
        if (undecided || !down) return
        finger!.pulling = true
      } else if (event.cancelable) event.preventDefault()
      const way = resisted(Math.max(dy - SLOP, 0))
      farEnough = way >= FAR_ENOUGH
      // Set straight on the page: drawing everything again for every move would lag behind the finger.
      element.style.setProperty('--pulled', `${way}px`)
      setPulled(farEnough ? 'far enough' : 'not far enough')
    }

    function onEnd(event: TouchEvent) {
      if (!finger?.pulling) return letBack()
      // Otherwise the browser could take it for a tap on what is under the finger.
      if (event.cancelable) event.preventDefault()
      const reads = farEnough && latest.current.enabled
      letBack()
      if (reads) latest.current.onPull()
    }

    // Not React's: it only listens passively to moves, and then the browser can't be kept from scrolling.
    element.addEventListener('touchstart', onStart, { passive: true })
    element.addEventListener('touchmove', onMove, { passive: false })
    element.addEventListener('touchend', onEnd, { passive: false })
    element.addEventListener('touchcancel', letBack)
    return () => {
      element.removeEventListener('touchstart', onStart)
      element.removeEventListener('touchmove', onMove)
      element.removeEventListener('touchend', onEnd)
      element.removeEventListener('touchcancel', letBack)
    }
  }, [page])

  return pulled
}
