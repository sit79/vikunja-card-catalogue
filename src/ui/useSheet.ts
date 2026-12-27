import { useState } from 'react'

/** Whether a sheet of the iPhone layout is open. */
export function useSheet(phone: boolean) {
  const [open, setOpen] = useState(false)
  // Turned on its side, a phone has no sheets; they don't come back by themselves either.
  if (open && !phone) setOpen(false)
  const close = () => setOpen(false)
  return {
    open: open && phone,
    show: () => setOpen(true),
    close,
    /** The action, first putting the sheet away, so that the user sees the card. */
    closing: <Args extends unknown[]>(action: (...args: Args) => void) => (...args: Args) => {
      close()
      action(...args)
    },
  }
}
