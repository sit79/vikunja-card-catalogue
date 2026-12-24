import type { ReactNode } from 'react'

interface Props {
  /** What is being typed, e.g. "Retyping card #12". */
  title: string
  saveLabel: string
  onSave(): Promise<void>
  /** Takes it out of the typewriter, dropping what wasn't saved. */
  onCancel(): void
  /** A change is on its way to Vikunja: the controls wait. */
  saving: boolean
  children: ReactNode
}

/** A card in the typewriter: its fields, with Cancel and a save button below. */
export function TypewriterCard({ title, saveLabel, onSave, onCancel, saving, children }: Props) {
  return (
    <article className="card-face card-retype ruled" aria-label={title}>
      <h2 className="back-title">{title}</h2>
      <form
        className="retype"
        onSubmit={(event) => {
          event.preventDefault()
          if (!saving) void onSave()
        }}
      >
        {children}
        <div className="retype-actions">
          <button type="button" className="btn" disabled={saving} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-ink" disabled={saving}>
            {saveLabel}
          </button>
        </div>
      </form>
    </article>
  )
}
