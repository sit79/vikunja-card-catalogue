import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** Gets the sheet's element while it is open, and null once it is put away. */
export type SheetRef = (sheet: HTMLDialogElement | null) => void

interface Props {
  /** What a screen reader calls it. */
  name: string
  onClose(): void
  sheetRef: SheetRef
  children: ReactNode
  /** Below Close, at the very foot. */
  foot?: ReactNode
}

/** A sheet of the iPhone layout, slid up over the card. Escape or a tap beside it puts it away, as Close does. */
export function Sheet({ name, onClose, sheetRef, children, foot }: Props) {
  const sheet = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = sheet.current!
    dialog.showModal()
    sheetRef(dialog)
    return () => {
      sheetRef(null)
      // Closed, not just taken off the page: that puts the focus back where it was.
      dialog.close()
    }
  }, [sheetRef])

  return (
    <dialog
      ref={sheet}
      className="sheet"
      aria-label={name}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // The dialog fills the screen around its paper, so a tap that lands on the dialog itself is one on the shade.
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
