import { useEffect, useState } from 'react'

/** From when the page is at rest: a little longer than it takes to slide back after a pull (in the styles). */
const UNTIL_IT_HITS_MS = 420
/** As long as the beam, the glints and the glow take together (in the styles). */
const SHINES_MS = 1600

/**
 * Whether sunlight is on the knob: once each time the catalogue was read (`timesRead` goes up; 0: not yet), as soon as
 * the page is at rest. When it can't shine, because of a sheet, say, it ends or doesn't come at all, and isn't made up for.
 */
export function useSunlight(timesRead: number, { canShine, pageAtRest }: { canShine: boolean; pageAtRest: boolean }): boolean {
  const [sunlight, setSunlight] = useState<'due' | 'shining' | null>(null)
  const [seen, setSeen] = useState(0)
  if (timesRead !== seen) {
    setSeen(timesRead)
    setSunlight(timesRead > 0 && canShine ? 'due' : null)
  } else if (sunlight && !canShine) setSunlight(null)
  const waits = sunlight === 'due' && !pageAtRest
  useEffect(() => {
    if (!sunlight || waits) return
    const timer = setTimeout(() => setSunlight(sunlight === 'due' ? 'shining' : null), sunlight === 'due' ? UNTIL_IT_HITS_MS : SHINES_MS)
    return () => clearTimeout(timer)
  }, [sunlight, waits])
  return sunlight === 'shining' && canShine
}
