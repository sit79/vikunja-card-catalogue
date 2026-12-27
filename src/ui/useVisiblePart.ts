import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void) {
  const viewport = window.visualViewport
  viewport?.addEventListener('resize', onChange)
  viewport?.addEventListener('scroll', onChange)
  return () => {
    viewport?.removeEventListener('resize', onChange)
    viewport?.removeEventListener('scroll', onChange)
  }
}

/**
 * The part of the page, from top to bottom, that can be seen, for something with a fixed position to lie in. With the on-screen
 * keyboard open an iPhone keeps the page's size and pushes it up, so what is fixed at the page's top or bottom can be out of sight.
 * Both are undefined where the browser doesn't say.
 */
export function useVisiblePart(): { top: number | undefined; height: number | undefined } {
  const top = useSyncExternalStore(subscribe, () => window.visualViewport?.offsetTop)
  const height = useSyncExternalStore(subscribe, () => window.visualViewport?.height)
  return { top, height }
}
