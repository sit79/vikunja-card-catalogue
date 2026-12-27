import { useLayoutEffect, useRef, type RefObject } from 'react'
import { StarGlints, StarsOfLeo } from './StarsOfLeo'

/** What a screen reader calls the knob and its sheet. */
export const KNOB_NAME = 'Cabinets and log out'

/**
 * The brass knob at the bottom of the iPhone layout, which opens the cabinet sheet. It is in the
 * bottom bar or, without one, by itself; `hadFocus` is shared by the two, so that the focus stays on
 * the knob when one takes the place of the other, as when another cabinet is opened. While it is `sunlit`, a beam of light passes over it.
 */
export function Knob({ onOpen, hadFocus, sunlit }: { onOpen(focused: boolean): void; hadFocus: RefObject<boolean>; sunlit: boolean }) {
  const button = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const knob = button.current!
    if (hadFocus.current && document.activeElement === document.body) knob.focus({ preventScroll: true })
    hadFocus.current = false
    return () => {
      hadFocus.current = document.activeElement === knob
    }
  }, [hadFocus])
  return (
    <button ref={button} type="button" className={sunlit ? 'knob sunlit' : 'knob'} aria-label={KNOB_NAME} aria-haspopup="dialog" onClick={() => onOpen(document.activeElement === button.current)}>
      <StarsOfLeo />
      {sunlit && (
        <>
          <span className="brass-disc">
            <span className="beam" />
          </span>
          <StarGlints />
        </>
      )}
    </button>
  )
}
