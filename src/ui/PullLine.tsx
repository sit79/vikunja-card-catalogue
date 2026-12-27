import { useState } from 'react'
import { useReducedMotion } from './useMedia'

/** The typed line on the bare wood above a page that is pulled down. Once there is nothing to say (null), it goes away with the page sliding back over it. */
export function PullLine({ text }: { text: string | null }) {
  const reducedMotion = useReducedMotion()
  const [shown, setShown] = useState(text)
  if (text !== shown && (text !== null || reducedMotion)) setShown(text)
  if (shown === null) return null
  return (
    <p className="pull-line" role="status" aria-hidden={text === null} onTransitionEnd={() => setShown(text)}>
      {shown}
    </p>
  )
}
