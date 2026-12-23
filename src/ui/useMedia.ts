import { useCallback, useSyncExternalStore } from 'react'

/** A narrow screen used with a finger. The one place that decides which layout is shown; the styles follow the `phone` class. */
const PHONE = '(max-width: 600px) and (pointer: coarse)'
/** The one place that decides whether anything moves by itself; the styles animate only inside the `motion` class. */
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** Whether to show the iPhone layout rather than the desktop one. */
export const usePhone = () => useMedia(PHONE)

/** Whether the user has Reduce Motion on. */
export const useReducedMotion = () => useMedia(REDUCED_MOTION)
