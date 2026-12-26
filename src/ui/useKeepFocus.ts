import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

/** Whether an element is gone, or on a card that lies behind or is moving away. */
const isGone = (element: Element) => !element.isConnected || element.closest('[inert]') !== null

/** The card on view, of all that lie in the pile. */
export const cardOnView = (area: Element | null) => [...(area?.querySelectorAll<HTMLElement>('.card-face') ?? [])].find((card) => !isGone(card))

/**
 * Keeps the focus where it was while a change is on its way: the controls wait then, and a waiting
 * control loses the focus in the browser, as does a checklist box when the description is drawn
 * again. Once the controls work again, the same one gets it back, unless the user has gone on
 * meanwhile. A control that is gone by then, as when a drawer's last card is filed, leaves it to the card.
 */
export function useKeepFocus(area: RefObject<HTMLElement | null>, waiting: boolean) {
  const find = useRef<(() => HTMLElement | null | undefined) | null>(null)

  // Before the browser takes the focus off the control that just started to wait.
  useLayoutEffect(() => {
    if (!waiting) return
    const focused = document.activeElement
    if (!(focused instanceof HTMLElement) || !area.current?.contains(focused)) return
    // A box is drawn anew, so it is found again by its place on its card: never on another card that came on view meanwhile.
    const card = focused.closest('.card-face')
    const boxes = () => [...(card && !isGone(card) ? card.querySelectorAll<HTMLElement>('input.tick') : [])]
    const place = boxes().indexOf(focused)
    if (place >= 0) find.current = () => boxes()[place]
    else find.current = () => (isGone(focused) ? cardOnView(area.current) : focused)
  }, [area, waiting])

  // After the controls inside work again: their effects run before this one.
  useEffect(() => {
    if (waiting) return
    if (document.activeElement === document.body) find.current?.()?.focus({ preventScroll: true })
    find.current = null
  }, [waiting])
}
