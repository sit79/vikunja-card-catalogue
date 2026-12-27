import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { cardCount, finder, isBlank, labelsOn, PRIORITY_NAMES, priorityAndAbove } from '../catalogue/mapping'
import type { Card, FindQuery } from '../catalogue/types'
import { Sheet, type SheetRef } from './Sheet'

const NOTHING: FindQuery = { text: '', label: null, lowestPriority: 0 }

interface Props {
  /** All cards of the open cabinet. */
  cards: Card[]
  /** What the cards shown were found by; null while all are shown. */
  query: FindQuery | null
  onFind(query: FindQuery): void
  onShowAll(): void
  onClose(): void
  sheetRef: SheetRef
}

/** Where the user says which cards to find. Its button counts them while the user types. */
export function FindSheet({ cards, query, onFind, onShowAll, onClose, sheetRef }: Props) {
  const id = useId()
  const [typed, setTyped] = useState(query ?? NOTHING)
  const find = useMemo(() => finder(cards), [cards])
  const labels = useMemo(() => labelsOn(cards, query?.label), [cards, query])
  const found = find(typed)
  const words = useRef<HTMLInputElement>(null)
  // Once the sheet is open: it gives the focus to its first control itself. In the same go as the tap, or an iPhone keeps its keyboard shut.
  useLayoutEffect(() => {
    words.current?.focus()
    words.current?.select()
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onFind(typed)
  }
  return (
    <Sheet name="Find a card" onClose={onClose} sheetRef={sheetRef} typedIn>
      <h2>Find a card</h2>
      <form className="find-form" onSubmit={submit}>
        <label htmlFor={`${id}-words`}>Card number or words</label>
        <input ref={words} id={`${id}-words`} className="field" type="text" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" value={typed.text} onChange={(e) => setTyped({ ...typed, text: e.target.value })} />
        <label htmlFor={`${id}-label`}>Label</label>
        <select id={`${id}-label`} className="field" value={typed.label?.id ?? ''} onChange={(e) => setTyped({ ...typed, label: labels.find((l) => l.id === Number(e.target.value)) ?? null })}>
          <option value="">Any label</option>
          {labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <label htmlFor={`${id}-priority`}>Priority</label>
        <select id={`${id}-priority`} className="field" value={typed.lowestPriority} onChange={(e) => setTyped({ ...typed, lowestPriority: Number(e.target.value) })}>
          {PRIORITY_NAMES.map((name, value) => <option key={name} value={value}>{priorityAndAbove(value)}</option>)}
        </select>
        <button type="submit" className="btn btn-ink" disabled={found.length === 0}>
          {isBlank(typed) ? 'Show cards' : found.length === 0 ? 'No card found' : found.length === 1 ? `Show card #${found[0].number}` : `Show ${cardCount(found.length)}`}
        </button>
      </form>
      {query && <button type="button" className="btn" onClick={onShowAll}>Show all cards</button>}
    </Sheet>
  )
}
