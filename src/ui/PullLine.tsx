import { useEffect, useState } from 'react'
import { useReducedMotion } from './useMedia'

/** A little longer than the page takes to slide back (in the styles). */
const GONE_MS = 420

/** The typed line on the bare wood above a page that is pulled down. Once there is nothing to say (null), it goes away with the page sliding back over it. */
export function PullLine({ text }: { text: string | null }) {
  const reducedMotion = useReducedMotion()
  const [shown, setShown] = useState(text)
  if (text !== shown && (text !== null || reducedMotion)) setShown(text)
  const leaving = text === null && shown !== null
  // By the clock: a slide that is interrupted, or has no way to go, doesn't say that it is over.
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => setShown(null), GONE_MS)
    return () => clearTimeout(timer)
  }, [leaving])
  if (shown === null) return null
  return (
    <p className="pull-line" role="status" aria-hidden={leaving}>
      {shown}
    </p>
  )
}
