import { useEffect, useState } from 'react'

/** From when the page is let go: a little longer than it takes to slide back after a pull (in the styles). */
const UNTIL_IT_HITS_MS = 420
/** As long as the beam, the glints and the glow take together (in the styles). */
const SHINES_MS = 1600

/**
 * Whether sunlight is on the knob: once each time the catalogue was read (`timesRead` goes up; 0: not yet), as soon as
 * the page is back in its place. When it can't shine, because of a sheet, say, it ends or doesn't come at all, and isn't made
 * up for. Light that is still due gives way to a new reading, which may fail.
 */
export function useSunlight(timesRead: number, { canShine, reading, pageHeldDown }: { canShine: boolean; reading: boolean; pageHeldDown: boolean }): boolean {
  const [sunlight, setSunlight] = useState<'due' | 'shining' | null>(null)
  const [seen, setSeen] = useState(0)
  if (timesRead !== seen) {
    setSeen(timesRead)
    setSunlight(timesRead > 0 && canShine ? 'due' : null)
  } else if ((sunlight && !canShine) || (sunlight === 'due' && reading)) setSunlight(null)
  const waits = sunlight === 'due' && pageHeldDown
  useEffect(() => {
    if (!sunlight || waits) return
    const timer = setTimeout(() => setSunlight(sunlight === 'due' ? 'shining' : null), sunlight === 'due' ? UNTIL_IT_HITS_MS : SHINES_MS)
    return () => clearTimeout(timer)
  }, [sunlight, waits])
  return sunlight === 'shining' && canShine
}
