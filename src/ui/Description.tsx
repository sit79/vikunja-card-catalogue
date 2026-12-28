import { useEffect, useMemo, useRef } from 'react'
import type { LoadAttachment } from '../catalogue/store'
import { checklistItemAt, sanitiseDescription } from '../catalogue/vikunjaHtml'
import { hasSelectedText } from './hasSelectedText'
import { showImage } from './showImage'

/** A finger that stays down longer than this (ms) is a long press, not a tap. */
const LONG_PRESS = 500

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
    if (!onToggleItem || !box.current || target.closest('a')) return
    const item = checklistItemAt(target, box.current)
    if (!item) return
    // A long press on an item's text, or dragging the mouse over it, is for selecting it. The box always ticks.
    const longPress = touchedAt.current !== null && event.timeStamp - touchedAt.current > LONG_PRESS
    if (!target.matches('input') && (longPress || hasSelectedText(item.element))) return
    // The box stays as it is: it changes only when the card comes back from Vikunja (the store ignores clicks while saving).
    event.preventDefault()
    onToggleItem(item.index, item.text)
  }

  function onPointerDown(event: React.PointerEvent) {
    touchedAt.current = event.pointerType === 'touch' ? event.timeStamp : null
  }

  if (!safe.trim()) return null
  return <div ref={box} className={className} onPointerDown={onPointerDown} onClick={onClick} dangerouslySetInnerHTML={{ __html: safe }} />
}
