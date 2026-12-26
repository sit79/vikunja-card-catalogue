import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { labelSuggestions, type TypedLabel } from '../catalogue/mapping'
import type { Card, CardLabel } from '../catalogue/types'

interface Props {
  /** The card as it is; null for a new one. */
  card: Card | null
  /** The label as typed so far; saved only with the card. */
  label: TypedLabel | null
  onChange(label: TypedLabel | null): void
  /** Reads the labels to suggest. */
  loadLabels(): Promise<CardLabel[]>
  /** A change is on its way to Vikunja: the controls wait. */
  saving: boolean
}

/**
 * The Label line of the Retype view: the card's label, by its full name, with × to take it off, or a field to set
 * one. A card with several labels shows them read-only: the catalogue doesn't change those.
 */
export function LabelLine({ card, label, onChange, loadLabels, saving }: Props) {
  const headingId = useId()
  // Once the label was changed here, the focus follows: from the × to the field, and from the field to
  // the label's name rather than its ×, so that a second Enter doesn't take it straight off again.
  const [changed, setChanged] = useState(false)
  const change = (to: TypedLabel | null) => {
    setChanged(true)
    onChange(to)
  }
  const nameShown = useCallback((name: HTMLSpanElement | null) => {
    if (changed) name?.focus()
  }, [changed])
  const isNew = label?.id === null
  const set = label && (label.id !== null || label.isNew) ? label : null
  return (
    <div role="group" aria-labelledby={headingId} className="retype-label-line">
      <span id={headingId} className="retype-label">
        Label
      </span>
      {card && card.labels.length > 1 ? (
        <>
          <p>{card.labels.map((l) => l.name).join(', ')}</p>
          <p className="retype-hint">This card has several labels; edit them in Vikunja.</p>
        </>
      ) : set ? (
        <div className="retype-set-label">
          <span ref={nameShown} tabIndex={-1}>
            {set.name}
            {isNew && ' (new label)'}
          </span>
          <button type="button" className="take-off" aria-label={`Take the label “${set.name}” off`} disabled={saving} onClick={() => change(null)}>
            ×
          </button>
        </div>
      ) : (
        <LabelField text={label?.name ?? ''} autoFocus={changed} onType={(name) => onChange(name ? { id: null, name, isNew: false } : null)} onPick={change} loadLabels={loadLabels} saving={saving} />
      )}
    </div>
  )
}

/** Vikunja's longest label title. */
const MAX_NAME = 250

/** A field that suggests the user's labels as they type, and a new label for a name that doesn't exist. */
function LabelField({ text, autoFocus, onType, onPick, loadLabels, saving }: {
  text: string
  autoFocus: boolean
  onType(text: string): void
  onPick(label: TypedLabel): void
  loadLabels: Props['loadLabels']
  saving: boolean
}) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [labels, setLabels] = useState<CardLabel[] | 'failed' | null>(null)
  const reading = useRef(false)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)

  // The labels are read when the field is first entered, and again on the next visit if that failed.
  const enter = () => {
    setOpen(true)
    if (reading.current || Array.isArray(labels)) return
    reading.current = true
    loadLabels()
      .then(setLabels, () => setLabels('failed'))
      .finally(() => (reading.current = false))
  }

  useEffect(() => {
    if (autoFocus) field.current?.focus()
  }, [autoFocus])

  const found = Array.isArray(labels) ? labelSuggestions(labels, text) : { labels: [], newLabel: null }
  const options: { label: TypedLabel; says: string }[] = [
    ...found.labels.map((label) => ({ label, says: label.name })),
    ...(found.newLabel ? [{ label: { id: null, name: found.newLabel, isNew: true }, says: `New label: ${found.newLabel}` }] : []),
  ]
  const showing = open && !saving && options.length > 0
  const optionId = (i: number) => `${id}-option-${i}`
  const activeId = showing && options[active] ? optionId(active) : undefined

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  function onKeyDown(event: React.KeyboardEvent) {
    if (saving || event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      if (options.length === 0) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive(!showing || active < 0 ? (step > 0 ? 0 : options.length - 1) : (active + step + options.length) % options.length)
    } else if (event.key === 'Escape' && showing) {
      event.preventDefault()
      setOpen(false)
      setActive(-1)
    } else if (event.key === 'Enter' && activeId) {
      // Picks the suggestion; without one, Enter saves the card as in the title field.
      event.preventDefault()
      onPick(options[active].label)
    }
  }

  return (
    <div className="label-field">
      <input
        ref={field}
        className="field"
        type="text"
        role="combobox"
        aria-label="Label"
        aria-autocomplete="list"
        aria-expanded={showing}
        aria-controls={showing ? `${id}-options` : undefined}
        aria-activedescendant={activeId}
        autoComplete="off"
        maxLength={MAX_NAME}
        value={text}
        readOnly={saving}
        onFocus={enter}
        onClick={enter}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          onType(event.target.value)
          setOpen(true)
          setActive(event.target.value.trim() ? 0 : -1)
        }}
        onKeyDown={onKeyDown}
      />
      {showing && (
        <ul id={`${id}-options`} role="listbox" aria-label="Labels" className="label-suggestions">
          {options.map(({ label, says }, i) => (
            // Pressing the mouse here would take the focus from the field, which closes the list before the click.
            <li key={label.id ?? 'new'} id={optionId(i)} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(label)}>
              {says}
            </li>
          ))}
        </ul>
      )}
      {labels === 'failed' && <p className="retype-hint" role="status">Your labels couldn’t be read from Vikunja; click the field again to retry.</p>}
    </div>
  )
}
