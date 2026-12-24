import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { VersionLine } from './VersionLine'

interface Props {
  title: string
  onClose(): void
  /** The filing actions. */
  children: ReactNode
  version: string | null
}

/** The iPhone's File sheet: the filing actions, slid up over the card. Escape or a tap beside it puts it away, as Close does. */
export function FileSheet({ title, onClose, children, version }: Props) {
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
      className="file-sheet"
      aria-labelledby="file-sheet-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // The dialog has no padding of its own, so only a tap on the shade around it lands on the dialog itself.
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="file-sheet-content ruled">
        <h2 id="file-sheet-title">{title}</h2>
        {children}
        <button type="button" className="btn btn-plain" onClick={onClose}>
          Close
        </button>
        <VersionLine version={version} />
      </div>
    </dialog>
  )
}
