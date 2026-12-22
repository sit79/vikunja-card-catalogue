import DOMPurify from 'dompurify'
import { useEffect, useMemo, useRef } from 'react'
import { checklistItem, TASK_ITEM, vikunjaAttachment } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'

const purify = DOMPurify(window)

/**
 * Vikunja's description HTML made safe to show: no scripts, event handlers or form controls
 * other than checklist boxes. Checklist boxes are read-only and named after their item, links
 * open in a new tab, and images that are Vikunja attachments wait for `loadAttachment`
 * (they need the login, so the browser must not fetch them on its own).
 */
function sanitiseDescription(html: string): string {
  const fragment = purify.sanitize(html, {
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'option'],
    FORBID_ATTR: ['style'],
    RETURN_DOM_FRAGMENT: true,
  }) ?? document.createDocumentFragment()
  for (const input of fragment.querySelectorAll('input')) {
    const li = input.closest(TASK_ITEM)
    if (input.type !== 'checkbox' || !li) {
      input.remove()
      continue
    }
    const item = checklistItem(li)
    input.toggleAttribute('checked', item.checked)
    input.className = 'tick'
    input.setAttribute('aria-label', item.text)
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
  loadAttachment: LoadAttachment
  /** Ticks or unticks a checklist item, by its position among all items and its text; without it the boxes are read-only. */
  onToggleItem?(index: number, text: string): void
  /** A change is on its way to Vikunja: the boxes wait. */
  saving?: boolean
  className?: string
}

/** A card's description (or a pencil note), with its formatting, checklists and images. */
export function Description({ html, loadAttachment, onToggleItem, saving = false, className = 'description' }: Props) {
  const safe = useMemo(() => sanitiseDescription(html), [html])
  const box = useRef<HTMLDivElement>(null)

  // The boxes wait while a change is saved; they are disabled in place, so the description isn't redrawn.
  useEffect(() => {
    box.current?.querySelectorAll('input.tick').forEach((input) => input.toggleAttribute('disabled', saving || !onToggleItem))
  }, [safe, saving, onToggleItem])

  useEffect(() => {
    const urls: string[] = []
    let live = true
    for (const img of box.current?.querySelectorAll<HTMLImageElement>('img[data-attachment]') ?? []) {
      const ref = vikunjaAttachment(img.dataset.attachment!)
      if (!ref) continue
      loadAttachment(ref).then(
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

  /** A click on a box or an item's text asks for the tick; the box itself changes only once Vikunja accepts. */
  function onClick(event: React.MouseEvent<HTMLDivElement>) {
    const target = event.target as Element
    const li = target.closest(TASK_ITEM)
    // The innermost item: a click in a nested item ticks that one, not its parent.
    if (!onToggleItem || !li || target.closest('a') || !box.current) return
    // The box stays as it is: it changes only when the card comes back from Vikunja (the store ignores clicks while saving).
    event.preventDefault()
    onToggleItem([...box.current.querySelectorAll(TASK_ITEM)].indexOf(li), checklistItem(li).text)
  }

  if (!safe.trim()) return null
  return <div ref={box} className={className} onClick={onClick} dangerouslySetInnerHTML={{ __html: safe }} />
}
