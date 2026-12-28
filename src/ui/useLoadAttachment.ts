import { createContext, useContext } from 'react'
import type { LoadAttachment } from '../catalogue/store'

/**
 * Downloads the attached images in Vikunja's HTML. Only the two components that show that HTML,
 * `Description` and `TypewriterEditor`, read it, so what lies between them and the catalogue doesn't pass it on.
 */
export const LoadAttachmentContext = createContext<LoadAttachment | null>(null)

export function useLoadAttachment(): LoadAttachment {
  const loadAttachment = useContext(LoadAttachmentContext)
  if (!loadAttachment) throw new Error('No LoadAttachmentContext above this component')
  return loadAttachment
}
