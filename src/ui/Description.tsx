import DOMPurify from 'dompurify'
import { useEffect, useMemo, useRef } from 'react'
import { vikunjaAttachment } from '../catalogue/mapping'

const purify = DOMPurify(window)

/**
 * Vikunja's description HTML made safe to show: no scripts, event handlers or form controls
 * other than checklist boxes. Checklist boxes are read-only and named after their item, links
 * open in a new tab, and images that are Vikunja attachments wait for `loadAttachment`
 * (they need the login, so the browser must not fetch them on its own).
 */
export function sanitiseDescription(html: string): string {
  const fragment = purify.sanitize(html, {
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'option'],
    RETURN_DOM_FRAGMENT: true,
  }) ?? document.createDocumentFragment()
  for (const input of fragment.querySelectorAll('input')) {
    const item = input.closest('li[data-type="taskItem"]')
    if (input.type !== 'checkbox' || !item) {
      input.remove()
      continue
    }
    const ticked = item.getAttribute('data-checked') === 'true'
    input.toggleAttribute('checked', ticked)
    input.setAttribute('disabled', '')
    input.className = 'tick'
    input.setAttribute('aria-label', (item.querySelector(':scope > div')?.textContent ?? '').trim())
  }
  for (const link of fragment.querySelectorAll('a[href]')) {
    link.setAttribute('target', '_blank')
    link.setAttribute('rel', 'noopener noreferrer')
  }
  for (const img of fragment.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src')!
    if (vikunjaAttachment(src)) {
      img.setAttribute('data-attachment', src)
      img.removeAttribute('src')
    }
  }
  const holder = document.createElement('div')
  holder.append(fragment)
  return holder.innerHTML
}

interface Props {
  html: string
  loadAttachment(taskId: number, attachmentId: number): Promise<Blob>
}

/** A card's description, with its formatting, checklists and images. */
export function Description({ html, loadAttachment }: Props) {
  const safe = useMemo(() => sanitiseDescription(html), [html])
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const urls: string[] = []
    let live = true
    for (const img of box.current?.querySelectorAll<HTMLImageElement>('img[data-attachment]') ?? []) {
      const ref = vikunjaAttachment(img.dataset.attachment!)
      if (!ref) continue
      loadAttachment(ref.taskId, ref.attachmentId).then(
        (blob) => {
          if (!live) return
          const url = URL.createObjectURL(blob)
          urls.push(url)
          img.src = url
        },
        () => {
          // The image stays empty; its alt text still says what it was.
        },
      )
    }
    return () => {
      live = false
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [safe, loadAttachment])

  if (!safe.trim()) return null
  return <div ref={box} className="description" dangerouslySetInnerHTML={{ __html: safe }} />
}
