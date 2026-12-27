import { useState } from 'react'

/** Whether a sheet is open. `possible`: whether this layout has it. */
export function useSheet(possible: boolean) {
  const [open, setOpen] = useState(false)
  // Turned on its side, a phone has no File or cabinet sheet; they don't come back by themselves either.
  if (open && !possible) setOpen(false)
  const close = () => setOpen(false)
  return {
    open: open && possible,
    show: () => setOpen(true),
    close,
    /** The action, first putting the sheet away, so that the user sees the card. */
    closing: <Args extends unknown[]>(action: (...args: Args) => void) => (...args: Args) => {
      close()
      action(...args)
    },
  }
}
