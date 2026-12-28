import type { LoadAttachment } from '../catalogue/store'
import { vikunjaAttachment } from '../catalogue/vikunjaHtml'

/**
 * Shows the image at this address in `img`. A Vikunja attachment needs the login, so it is
 * downloaded and shown from memory; other images load as they are. Returns the clean-up.
 */
export function showImage(img: HTMLImageElement, address: string, loadAttachment: LoadAttachment): () => void {
  const attachment = vikunjaAttachment(address)
  if (!attachment) {
    img.src = address
    return () => {}
  }
  let live = true
  let url: string | null = null
  loadAttachment(attachment).then(
    (blob) => {
      if (live) img.src = url = URL.createObjectURL(blob)
    },
    () => {
      // The image stays empty; its alt text still says what it was.
    },
  )
  return () => {
    live = false
    if (url) URL.revokeObjectURL(url)
  }
}
