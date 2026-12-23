import { useSyncExternalStore } from 'react'

/** A narrow screen used with a finger. The one place that decides which layout is shown; the styles follow the `phone` class. */
const PHONE = '(max-width: 600px) and (pointer: coarse)'

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** Whether to show the iPhone layout rather than the desktop one. */
export const usePhone = () => useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches)
