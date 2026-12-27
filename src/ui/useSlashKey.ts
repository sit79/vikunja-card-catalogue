import { useEffect, useRef } from 'react'
import { TEXT_FIELD } from './textField'

/** Calls `onSlash` when / is pressed, unless the user is typing or `active` is false. */
export function useSlashKey(active: boolean, onSlash: () => void) {
  const latest = useRef(onSlash)
  useEffect(() => {
    latest.current = onSlash
  })
  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      // `key` is the character, so it doesn't matter where the keyboard has it or whether it needs Shift.
      if (event.key !== '/' || event.ctrlKey || event.metaKey) return
      if (event.target instanceof Element && event.target.closest(TEXT_FIELD)) return
      // Or the / would be typed into the field that gets the focus, and Firefox would open its own search.
      event.preventDefault()
      latest.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [active])
}
