import type { Card } from '../catalogue/types'

/** The handwritten asterisk after a card's call number, and after the number on its tab, that says it has pencil notes. */
export function PencilAsterisk({ card }: { card: Card }) {
  if (!card.hasPencilNotes) return null
  return <span role="img" aria-label="Has pencil notes" title="Has pencil notes" className="pencil pencil-asterisk">*</span>
}
