import DOMPurify from 'dompurify'
import { useEffect, useMemo, useRef } from 'react'
import { checklistItem, completeChecklistItem, imageAddress, MENTION, nameMentions, TASK_ITEM, vikunjaAttachment } from '../catalogue/mapping'
import type { LoadAttachment } from '../catalogue/store'
import { hasSelectedText } from './hasSelectedText'
import { showImage } from './showImage'

const purify = DOMPurify(window)

/** A finger that stays down longer than this (ms) is a long press, not a tap. */
const LONG_PRESS = 500

/**
 * Vikunja's description HTML made safe to show: no scripts, event handlers or form controls
 * other than checklist boxes. Checklist boxes are read-only and named after their item, links
 * open in a new tab, and images that are Vikunja attachments wait for `loadAttachment`
 * (they need the login, so the browser must not fetch them on its own). Mentions show the user's name.
 */
function sanitiseDescription(html: string): string {
  const fragment = purify.sanitize(html, {
    ADD_TAGS: [MENTION],
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'option'],
    FORBID_ATTR: ['style'],
    RETURN_DOM_FRAGMENT: true,
  }) ?? document.createDocumentFragment()
  nameMentions(fragment)
  fragment.querySelectorAll(TASK_ITEM).forEach(completeChecklistItem)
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
  for (const img of fragment.querySelectorAll('img')) {
    const src = imageAddress(img.getAttribute('data-src'), img.getAttribute('src'))
    if (vikunjaAttachment(src)) {
      img.setAttribute('data-attachment', src)
      img.removeAttribute('src')
    } else if (src) img.setAttribute('src', src)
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
  /** When the finger went down; null for the mouse. */
  const touchedAt = useRef<number | null>(null)

  // The boxes wait while a change is saved; they are disabled in place, so the description isn't redrawn.
  useEffect(() => {
    box.current?.querySelectorAll('input.tick').forEach((input) => input.toggleAttribute('disabled', saving || !onToggleItem))
  }, [safe, saving, onToggleItem])

  useEffect(() => {
    const images = box.current?.querySelectorAll<HTMLImageElement>('img[data-attachment]') ?? []
    const cleanUps = [...images].map((img) => showImage(img, img.dataset.attachment!, loadAttachment))
    return () => cleanUps.forEach((cleanUp) => cleanUp())
  }, [safe, loadAttachment])

  /** A click on a box or an item's text asks for the tick; the box itself changes only once Vikunja accepts. */
  function onClick(event: React.MouseEvent<HTMLDivElement>) {
    const target = event.target as Element
    const li = target.closest(TASK_ITEM)
    // The innermost item: a click in a nested item ticks that one, not its parent.
    if (!onToggleItem || !li || target.closest('a') || !box.current) return
    // A long press on an item's text, or dragging the mouse over it, is for selecting it. The box always ticks.
    const longPress = touchedAt.current !== null && event.timeStamp - touchedAt.current > LONG_PRESS
    if (!target.matches('input') && (longPress || hasSelectedText(li))) return
    // The box stays as it is: it changes only when the card comes back from Vikunja (the store ignores clicks while saving).
    event.preventDefault()
    onToggleItem([...box.current.querySelectorAll(TASK_ITEM)].indexOf(li), checklistItem(li).text)
  }

  function onPointerDown(event: React.PointerEvent) {
    touchedAt.current = event.pointerType === 'touch' ? event.timeStamp : null
  }

  if (!safe.trim()) return null
  return <div ref={box} className={className} onPointerDown={onPointerDown} onClick={onClick} dangerouslySetInnerHTML={{ __html: safe }} />
}
