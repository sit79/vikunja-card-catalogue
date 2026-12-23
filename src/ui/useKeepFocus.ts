import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * Keeps the focus where it was while a change is on its way: the controls wait then, and a waiting
 * control loses the focus in the browser, as does a checklist box when the description is drawn
 * again. Once the controls work again, the same one gets it back, unless the user has gone on meanwhile.
 */
export function useKeepFocus(area: RefObject<HTMLElement | null>, waiting: boolean) {
  const find = useRef<(() => HTMLElement | null | undefined) | null>(null)

  // Before the browser takes the focus off the control that just started to wait.
  useLayoutEffect(() => {
    if (!waiting) return
    const focused = document.activeElement
    if (!(focused instanceof HTMLElement) || !area.current?.contains(focused)) return
    // A box is drawn anew, so it is found again by its place in the checklists.
    const boxes = () => [...(area.current?.querySelectorAll<HTMLElement>('input.tick') ?? [])]
    const place = boxes().indexOf(focused)
    find.current = place < 0 ? () => focused : () => boxes()[place]
  }, [area, waiting])

  // After the controls inside work again: their effects run before this one.
  useEffect(() => {
    if (waiting) return
    if (document.activeElement === document.body) find.current?.()?.focus({ preventScroll: true })
    find.current = null
  }, [waiting])
}
