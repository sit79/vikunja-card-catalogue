import { useEffect, useRef } from 'react'
import { tabTitle } from '../catalogue/mapping'
import type { Card } from '../catalogue/types'
import { PencilAsterisk } from './PencilAsterisk'
import { SignalClip } from './SignalClip'

interface Props {
  cards: Card[]
  /** Id of the card on view. */
  current: number | null
  onPick(cardId: number): void
  /** The card on view is being retyped: the tabs wait. */
  disabled: boolean
}

/** The row of card tabs along the drawer edge; it scrolls sideways and keeps the current tab in view. */
export function CardTabs({ cards, current, onPick, disabled }: Props) {
  const currentTab = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    currentTab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [current])

  return (
    <nav aria-label="Cards in this drawer" className="tabs strip">
      {cards.map((c) => (
        <button
          key={c.id}
          ref={c.id === current ? currentTab : undefined}
          type="button"
          className={c.id === current ? 'tab tab-current' : 'tab'}
          aria-current={c.id === current ? 'true' : undefined}
          disabled={disabled}
          onClick={() => onPick(c.id)}
        >
          <SignalClip priority={c.priority} className="tab-clip" />
          #{c.number}<PencilAsterisk card={c} />
          <br />
          {tabTitle(c.title)}
        </button>
      ))}
    </nav>
  )
}
