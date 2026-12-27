import { useLayoutEffect, useRef, type ReactNode } from 'react'

interface Props {
  /** What a screen reader calls it. */
  name: string
  onClose(): void
  children: ReactNode
  /** Below Close, at the very foot. */
  foot?: ReactNode
}

/** A sheet of the iPhone layout, slid up over the card. Escape or a tap beside it puts it away, as Close does. */
export function Sheet({ name, onClose, children, foot }: Props) {
  const sheet = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = sheet.current!
    dialog.showModal()
    // Closed, not just taken off the page: that puts the focus back where it was.
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={sheet}
      className="sheet"
      aria-label={name}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // The dialog has no padding of its own, so only a tap on the shade around it lands on the dialog itself.
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="sheet-content ruled">
        {children}
        <button type="button" className="btn btn-plain" onClick={onClose}>
          Close
        </button>
        {foot}
      </div>
    </dialog>
  )
}
