import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useVisiblePart } from './useVisiblePart'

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
  /** A sheet with a field to type in stays above the on-screen keyboard. */
  typedIn?: boolean
}

/** A sheet slid up over the card; in the desktop layout it lies in the middle, as a dialog. Escape or a tap beside it puts it away, as Close does. */
export function Sheet({ name, onClose, sheetRef, children, foot, typedIn = false }: Props) {
  const sheet = useRef<HTMLDialogElement>(null)
  const visiblePart = useVisiblePart()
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
      style={typedIn ? visiblePart : undefined}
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
