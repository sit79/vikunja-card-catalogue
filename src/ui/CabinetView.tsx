import { filingCabinets, onView, type Catalogue, type CatalogueReady } from '../catalogue/store'
import type { PencilNote } from '../catalogue/types'
import { useRef, useState } from 'react'
import { CardBack, NO_DRAFT, type PencilNoteDraft } from './CardBack'
import { CardFront, EmptyCard } from './CardFront'
import { CardTabs } from './CardTabs'
import { FilePanel, NewCardPanel } from './FilePanel'
import { RetypeCard } from './RetypeCard'

/** What is in the typewriter: the card on view (the Retype view), a new card, one of the card's pencil notes, or nothing. */
type InTypewriter = 'card' | 'new card' | PencilNote | null

interface Props {
  catalogue: Catalogue
  onLogout(): void
}

const cardCount = (n: number) => (n === 1 ? '1 card' : `${n} cards`)

/** A tap on these never turns the card over. */
const CONTROLS = 'a, button, input, select, option, textarea, label, summary, [role="button"]'
/** A touch that moves further than this is a drag, not a tap. */
const TAP_SLOP = 10

/**
 * A tap with a finger on the card turns it over (on a desk, the Turn over button does). Taps on the
 * card's controls are theirs.
 */
function useTapToTurn(turn: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null)
  return {
    onPointerDown(event: React.PointerEvent) {
      const target = event.target as Element
      start.current = event.pointerType === 'touch' && target.closest('article') && !target.closest(CONTROLS) ? { x: event.clientX, y: event.clientY } : null
    },
    onPointerUp(event: React.PointerEvent) {
      const from = start.current
      start.current = null
      if (from && Math.abs(event.clientX - from.x) < TAP_SLOP && Math.abs(event.clientY - from.y) < TAP_SLOP) turn()
    },
    onPointerCancel() {
      start.current = null
    },
  }
}

function Header({ state, catalogue, typing, onLogout }: { state: CatalogueReady | null; catalogue: Catalogue; typing: boolean; onLogout(): void }) {
  const { drawer, position } = state ? onView(state) : { drawer: null, position: 0 }
  const n = drawer?.cards.length ?? 0
  return (
    <header className="cabinet-header">
      <div className="cabinet-title">
        {state?.cabinet && (
          <div className="name-plate">
            <h1>{state.cabinet.name}</h1>
          </div>
        )}
        {drawer && (
          <p className="where" data-testid="where">
            {drawer.name} drawer · {n ? `Card ${position + 1} of ${n}` : 'Empty drawer'}
          </p>
        )}
      </div>
      <div className="header-actions">
        {state && state.cabinets.length > 1 && (
          <div role="group" aria-label="Cabinets" className="cabinet-switch">
            {state.cabinets.map((c) => (
              <button
                key={c.id}
                type="button"
                className={c.id === state.cabinet?.id ? 'seg seg-current' : 'seg'}
                aria-pressed={c.id === state.cabinet?.id}
                disabled={state.saving || typing}
                onClick={() => catalogue.openCabinet(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="btn btn-quiet" onClick={onLogout}>Log out</button>
      </div>
    </header>
  )
}

/** The open cabinet: drawer fronts, the open drawer's card tabs, the card on view and the buttons to browse. */
function OpenCabinet({ state, catalogue, inTypewriter, onTypewriter }: {
  state: CatalogueReady
  catalogue: Catalogue
  /** While something is in the typewriter, everything that would take it away waits until it is saved or cancelled. */
  inTypewriter: InTypewriter
  onTypewriter(inTypewriter: InTypewriter): void
}) {
  const typing = inTypewriter !== null
  const { drawer, card } = onView(state)
  // The card that is turned over, if any: going to another card shows its front.
  const [turnedId, setTurnedId] = useState<number | null>(null)
  const turned = card !== null && turnedId === card.id
  // The card being turned right now, for the flip: a card that merely comes forward doesn't flip.
  const [turningId, setTurningId] = useState<number | null>(null)
  const turn = () => {
    setTurnedId(turned ? null : (card?.id ?? null))
    setTurningId(card?.id ?? null)
  }
  // Pencil notes being typed, by card: kept here so that turning the card doesn't lose one.
  const [drafts, setDrafts] = useState<Record<number, PencilNoteDraft>>({})
  /** Puts the card on view or a new one in the typewriter. Saved or cancelled, the card on view is front up. */
  const putInTypewriter = (what: 'card' | 'new card') => {
    setTurnedId(null)
    onTypewriter(what)
  }
  const tap = useTapToTurn(() => !typing && turn())
  if (!state.drawers) return <p className="status" role="status">Opening the cabinet…</p>
  return (
    <>
      <nav aria-label="Drawers" className="drawers">
        {state.drawers.map((d) => (
          <button
            key={d.id}
            type="button"
            className={d.id === drawer?.id ? 'drw drw-open' : 'drw'}
            aria-current={d.id === drawer?.id ? 'true' : undefined}
            disabled={typing}
            onClick={() => catalogue.openDrawer(d.id)}
          >
            <span className="drw-label">{d.name}</span>
            <span className="drw-count">{cardCount(d.cards.length)}</span>
          </button>
        ))}
      </nav>
      {drawer && (
        <>
          <CardTabs cards={drawer.cards} current={card?.id ?? null} onPick={catalogue.goTo} disabled={typing} />
          <div className="desk">
            <div className="card-column">
              <div className={card && turningId === card.id ? 'card-stack turning' : 'card-stack'} onAnimationEnd={() => setTurningId(null)} {...tap}>
                <div className="card-behind card-behind-2" aria-hidden="true" />
                <div className="card-behind card-behind-1" aria-hidden="true" />
                {inTypewriter === 'new card' ? (
                  <RetypeCard
                    key="new"
                    card={null}
                    loadAttachment={catalogue.loadAttachment}
                    loadLabels={catalogue.loadLabels}
                    onSave={catalogue.typeNewCard}
                    onClose={() => onTypewriter(null)}
                    saving={state.saving}
                  />
                ) : card && inTypewriter === 'card' ? (
                  <RetypeCard
                    key={card.id}
                    card={card}
                    loadAttachment={catalogue.loadAttachment}
                    loadLabels={catalogue.loadLabels}
                    onSave={catalogue.retype}
                    onClose={() => onTypewriter(null)}
                    saving={state.saving}
                  />
                ) : card && turned ? (
                  <CardBack
                    key={card.id}
                    card={card}
                    loadPencilNotes={catalogue.loadPencilNotes}
                    loadAttachment={catalogue.loadAttachment}
                    draft={drafts[card.id] ?? NO_DRAFT}
                    onDraft={(draft) => setDrafts((all) => ({ ...all, [card.id]: draft }))}
                    onAdd={catalogue.addPencilNote}
                    onToggleCrossedOut={catalogue.toggleCrossedOut}
                    editing={typeof inTypewriter === 'string' ? null : inTypewriter}
                    onEditing={onTypewriter}
                    onSaveEdited={catalogue.editPencilNote}
                    saves={state.pencilNoteSaves}
                    saving={state.saving}
                  />
                ) : card ? (
                  <CardFront
                    key={card.id}
                    card={card}
                    loadAttachment={catalogue.loadAttachment}
                    onSetPriority={catalogue.setPriority}
                    onToggleItem={catalogue.toggleChecklistItem}
                    saving={state.saving}
                  />
                ) : (
                  <EmptyCard drawerName={drawer.name} />
                )}
              </div>
              {card && !typing && (
                <div className="card-nav">
                  <button type="button" className="btn" aria-label="Previous card" onClick={catalogue.previous}>‹ Previous</button>
                  <button type="button" className="btn" onClick={turn}>{turned ? 'Front' : 'Turn over'}</button>
                  <button type="button" className="btn" aria-label="Next card" onClick={catalogue.next}>Next ›</button>
                </div>
              )}
            </div>
            {!card && <NewCardPanel onTypeNew={() => putInTypewriter('new card')} disabled={state.saving || typing} />}
            {card && state.cabinet && (
              <FilePanel
                cabinets={filingCabinets(state)}
                where={{ cabinetId: state.cabinet.id, drawerId: drawer.id }}
                withdrawalCabinetId={state.withdrawalCabinetId}
                onRefile={catalogue.refile}
                onWithdraw={catalogue.withdraw}
                onRetype={() => putInTypewriter('card')}
                onTypeNew={() => putInTypewriter('new card')}
                disabled={state.saving || typing}
              />
            )}
          </div>
        </>
      )}
    </>
  )
}

/** A cabinet: name plate, drawer fronts, card tabs and the card on view. */
export function CabinetView({ catalogue, onLogout }: Props) {
  const { state } = catalogue
  const ready = state.status === 'ready' ? state : null
  const [inTypewriter, setInTypewriter] = useState<InTypewriter>(null)
  return (
    <div className="page">
      <Header state={ready} catalogue={catalogue} typing={inTypewriter !== null} onLogout={onLogout} />
      {state.status === 'loading' && <p className="status" role="status">Opening the catalogue…</p>}
      {state.status === 'failed' && <p className="status" role="alert">The catalogue could not be loaded from Vikunja.</p>}
      {ready && !ready.cabinet && <p className="status">You have no cabinets yet: no Vikunja project with a kanban view.</p>}
      {ready?.cabinet && <OpenCabinet state={ready} catalogue={catalogue} inTypewriter={inTypewriter} onTypewriter={setInTypewriter} />}
      <div className="slip-holder">
        {ready?.slip && (
          <p key={ready.slip.id} role={ready.slip.kind === 'error' ? 'alert' : 'status'} className={`slip slip-${ready.slip.kind}`}>
            {ready.slip.text}
          </p>
        )}
      </div>
    </div>
  )
}
