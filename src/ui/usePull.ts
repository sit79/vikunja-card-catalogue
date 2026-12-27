import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { hasSelectedText } from './hasSelectedText'
import { SLOP } from './useCardGestures'

/** The page has to come down this far for letting go to count. */
const FAR_ENOUGH = 64
/** The page resists: however long the finger's way, it never comes down further than this. */
const FURTHEST = 200
const resisted = (way: number) => (way * FURTHEST) / (way + FURTHEST)
/** The other way around: how far the finger went for the page to come down this far. */
const fingersWay = (down: number) => (down * FURTHEST) / (FURTHEST - down)

/** Where a finger never pulls: the bottom bar, and the knob on its own. */
const NOT_HERE = '.bottom-bar, .knob-alone'
export const TEXT_FIELD = 'input:not([type="checkbox"]), textarea, [contenteditable="true"]'

/** How far the page is pulled down: far enough for letting go to count, or not yet; null: it isn't. */
export type Pulled = 'not far enough' | 'far enough' | null

interface Finger {
  x: number
  y: number
  pulling: boolean
}

const nothing = () => {}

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
  // Goes up when a pull is over, as a quick flick can be before `pulled` was ever drawn.
  const [over, setOver] = useState(0)
  const latest = useRef({ enabled, onPull })
  useLayoutEffect(() => {
    latest.current = { enabled, onPull }
  })

  useEffect(() => {
    const element = page.current!
    let finger: Finger | null = null
    let farEnough = false
    let touched: Element | null = null

    function letBack() {
      listenOn(null)
      finger = null
      farEnough = false
      setPulled(null)
      if (element.style.getPropertyValue('--pulled')) setOver((n) => n + 1)
    }

    /** The browser tells only the element the finger went down on, even once that is gone from the page, as "Reading the pencil notes…" may be. */
    function listenOn(target: Element | null) {
      touched?.removeEventListener('touchmove', onMove as EventListener)
      touched?.removeEventListener('touchend', onEnd as EventListener)
      touched?.removeEventListener('touchcancel', letBack)
      touched = target
      touched?.addEventListener('touchmove', onMove as EventListener, { passive: false })
      touched?.addEventListener('touchend', onEnd as EventListener, { passive: false })
      touched?.addEventListener('touchcancel', letBack)
    }

    function onStart(event: TouchEvent) {
      const target = event.target as Element
      letBack()
      if (!latest.current.enabled || event.touches.length !== 1) return
      // With the on-screen keyboard open, a finger moves the page over it.
      if (target.closest(NOT_HERE) || isScrolledDown(target, element) || document.activeElement?.matches(TEXT_FIELD)) return
      finger = { x: event.touches[0].clientX, y: event.touches[0].clientY, pulling: false }
      listenOn(target)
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
        // The browser is scrolling already: then it is no pull, or the page would do both.
        if (!event.cancelable) return letBack()
        finger!.pulling = true
        // A page that is still sliding back is taken up where it is; the line above it is as high as it is down.
        const alreadyDown = element.querySelector('.pull-line')?.getBoundingClientRect().height ?? 0
        finger!.y -= fingersWay(alreadyDown)
      } else if (event.cancelable) event.preventDefault()
      const way = resisted(Math.max(event.touches[0].clientY - finger!.y - SLOP, 0))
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
    // Does nothing, but tells the browser from the start to wait for what a move is answered with.
    element.addEventListener('touchmove', nothing, { passive: false })
    return () => {
      element.removeEventListener('touchstart', onStart)
      element.removeEventListener('touchmove', nothing)
      listenOn(null)
    }
  }, [page])

  // Turned on its side in the middle of a pull, the iPhone has none any more.
  const now = enabled ? pulled : null
  // Together with the class that goes: any sooner, and the page would jump up before it starts to slide.
  useLayoutEffect(() => {
    if (now === null) page.current?.style.removeProperty('--pulled')
  }, [now, over, page])
  return now
}
