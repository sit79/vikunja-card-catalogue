import { failureReason } from '../catalogue/mapping'
import { ERROR_MS, filingCabinets, onView, type Catalogue, type CatalogueReady } from '../catalogue/store'
import type { Card, Drawer, PencilNote, RelatedCard } from '../catalogue/types'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CardBack, NO_DRAFT, type PencilNoteDraft } from './CardBack'
import { CardFront, EmptyCard } from './CardFront'
import { CardTabs } from './CardTabs'
import { FilePanel, FilingActions, TypeNewCard } from './FilePanel'
import { FileSheet } from './FileSheet'
import { NotLoaded } from './NotLoaded'
import { RetypeCard } from './RetypeCard'
import { Pile, usePile, type Place } from './Pile'
import type { Direction, Swiping } from './useCardGestures'
import { cardOnView, useKeepFocus } from './useKeepFocus'
import { usePhone, useReducedMotion } from './useMedia'
import { VersionLine } from './VersionLine'

/** What is in the typewriter: the card on view (the Retype view), a new card, one of the card's pencil notes, or nothing. */
type InTypewriter = 'card' | 'new card' | PencilNote | null

interface Props {
  catalogue: Catalogue
  /** Ends the session; rejects if Vikunja didn't end it. */
  onLogout(): Promise<void>
  version: string | null
}

/** What lies on the desk: a card with one side up, or an empty drawer's card. */
interface OnDesk {
  drawer: Drawer
  card: Card | null
  turned: boolean
}
const nameOnDesk = ({ drawer, card }: OnDesk) => (card ? `card ${card.id}` : `drawer ${drawer.id}`)

/** For the cards in the pile that aren't on view, one of which may still be under a finger. */
const NOT_SWIPING: Swiping = { onUncover() {}, onLetBack() {}, onSwipe() {} }

const cardCount = (n: number) => (n === 1 ? '1 card' : `${n} cards`)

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
function OpenCabinet({ state, catalogue, phone, inTypewriter, onTypewriter, version }: {
  state: CatalogueReady
  catalogue: Catalogue
  /** The iPhone layout: a bottom bar and a File sheet instead of the panel. */
  phone: boolean
  /** While something is in the typewriter, everything that would take it away waits until it is saved or cancelled. */
  inTypewriter: InTypewriter
  onTypewriter(inTypewriter: InTypewriter): void
  version: string | null
}) {
  const typing = inTypewriter !== null
  const { drawer, card, position } = onView(state)
  // The card that is turned over, if any: going to another card shows its front.
  const [turnedId, setTurnedId] = useState<number | null>(null)
  const turned = card !== null && turnedId === card.id
  // Forgotten once it is left, so that it is front up too when the user comes back to it.
  if (turnedId !== null && !turned) setTurnedId(null)
  const pile = usePile<OnDesk>({ top: drawer && { drawer, card, turned }, idOf: nameOnDesk, otherwise: 1, covered: typing })
  // The number pressed in a see-also goes away with its card: the focus goes to the card that comes on view,
  // unless the user has gone on meanwhile.
  const [lookingUp, setLookingUp] = useState(false)
  const stack = useRef<HTMLDivElement>(null)
  // A card that moves away gives up the focus, as if it were gone already.
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (focused instanceof HTMLElement && focused.closest('[inert]')) focused.blur()
  })
  useEffect(() => {
    if (!lookingUp || !card) return
    if (document.activeElement === document.body) cardOnView(stack.current)?.focus({ preventScroll: true })
    setLookingUp(false)
  }, [card, lookingUp])
  const turn = () => {
    setTurnedId(turned ? null : (card?.id ?? null))
    pile.turning()
  }
  /** The user goes back in the drawer. A drawer's only card stays where it is, so it must not decide the side for whatever comes next. */
  const goingBack = () => {
    if (drawer && drawer.cards.length > 1) pile.go(-1)
  }
  const previous = () => {
    goingBack()
    catalogue.previous()
  }
  /** Whether a card is in the open drawer, before the one on view. */
  const isFurtherLeft = (cardId: number) => drawer?.cards.slice(0, position).some((c) => c.id === cardId) ?? false
  const pick = (cardId: number) => {
    if (isFurtherLeft(cardId)) goingBack()
    catalogue.goTo(cardId)
  }
  const lookUp = (related: RelatedCard) => {
    if (related.cabinetId === state.cabinet?.id && isFurtherLeft(related.id)) goingBack()
    setLookingUp(true)
    catalogue.lookUp(related)
  }
  // Pencil notes being typed, by card: kept here so that turning the card doesn't lose one.
  const [drafts, setDrafts] = useState<Record<number, PencilNoteDraft>>({})
  /** Puts the card on view or a new one in the typewriter. Saved or cancelled, the card on view is front up. */
  const putInTypewriter = (what: 'card' | 'new card') => {
    setTurnedId(null)
    onTypewriter(what)
  }
  /** The next or previous card, around the ends of the drawer; none for a drawer's only card. */
  const neighbour = (direction: Direction) => {
    const cards = drawer?.cards ?? []
    return cards.length > 1 ? cards[(position + direction + cards.length) % cards.length] : null
  }
  const swiping: Swiping = {
    onUncover(direction) {
      const behind = neighbour(direction)
      if (drawer && behind) pile.uncover({ drawer, card: behind, turned: false })
    },
    onLetBack: pile.letBack,
    onSwipe(direction, dragged) {
      if (!neighbour(direction)) return
      pile.go(direction, dragged)
      if (direction === 1) catalogue.next()
      else catalogue.previous()
    },
  }
  const [sheetOpen, setSheetOpen] = useState(false)
  // Turned on its side, a phone has no File sheet; it doesn't come back by itself either.
  if (sheetOpen && !phone) setSheetOpen(false)
  if (!state.drawers) return <p className="status" role="status">Opening the cabinet…</p>

  /** The filing action, also putting the File sheet away if it is open. */
  const closingSheet = <Args extends unknown[]>(action: (...args: Args) => void) => (...args: Args) => {
    setSheetOpen(false)
    action(...args)
  }
  const waiting = state.saving || typing
  const typeNew = closingSheet(() => putInTypewriter('new card'))
  const filingActions = card && drawer && state.cabinet ? (
    <FilingActions
      cabinets={filingCabinets(state)}
      where={{ cabinetId: state.cabinet.id, drawerId: drawer.id }}
      withdrawalCabinetId={state.withdrawalCabinetId}
      onRefile={closingSheet(catalogue.refile)}
      onWithdraw={closingSheet(catalogue.withdraw)}
      onRetype={closingSheet(() => putInTypewriter('card'))}
      retypeLabel={phone ? 'Retype card' : 'Retype title & description'}
      onTypeNew={typeNew}
      disabled={waiting}
    />
  ) : (
    <TypeNewCard onTypeNew={typeNew} disabled={waiting} />
  )
  const drawOnDesk = ({ drawer, card, turned }: OnDesk, place: Place) => {
    if (!card) return <EmptyCard drawerName={drawer.name} />
    const onView = place === 'on view'
    if (!turned) {
      return (
        <CardFront
          card={card}
          loadAttachment={catalogue.loadAttachment}
          swiping={onView ? swiping : NOT_SWIPING}
          onLookUp={lookUp}
          onSetPriority={catalogue.setPriority}
          onToggleItem={catalogue.toggleChecklistItem}
          saving={state.saving}
        />
      )
    }
    return (
      <CardBack
        card={card}
        loadPencilNotes={catalogue.loadPencilNotes}
        loadAttachment={catalogue.loadAttachment}
        swiping={onView ? swiping : NOT_SWIPING}
        draft={drafts[card.id] ?? NO_DRAFT}
        onDraft={(draft) => setDrafts((all) => ({ ...all, [card.id]: draft }))}
        onAdd={catalogue.addPencilNote}
        onToggleCrossedOut={catalogue.toggleCrossedOut}
        editing={onView && typeof inTypewriter !== 'string' ? inTypewriter : null}
        onEditing={onTypewriter}
        onSaveEdited={catalogue.editPencilNote}
        saves={state.pencilNoteSaves}
        saving={state.saving}
      />
    )
  }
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
          <CardTabs cards={drawer.cards} current={card?.id ?? null} onPick={pick} disabled={typing} />
          <div className="desk">
            <div className="card-column">
              <div ref={stack} className="card-stack">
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
                ) : (
                  <Pile pile={pile}>{drawOnDesk}</Pile>
                )}
              </div>
              {!typing && (card || phone) && (
                <div className={phone ? 'card-nav bottom-bar' : 'card-nav'}>
                  <button type="button" className="btn" aria-label="Previous card" disabled={!card} onClick={previous}>{phone ? '‹' : '‹ Previous'}</button>
                  <button type="button" className="btn" disabled={!card} onClick={turn}>{turned ? 'Front' : 'Turn over'}</button>
                  {phone && <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setSheetOpen(true)}>File…</button>}
                  <button type="button" className="btn" aria-label="Next card" disabled={!card} onClick={catalogue.next}>{phone ? '›' : 'Next ›'}</button>
                </div>
              )}
            </div>
            {!phone && <FilePanel title={card ? 'File this card' : 'File a card'}>{filingActions}</FilePanel>}
            {phone && sheetOpen && (
              <FileSheet title={card ? `File card #${card.number}` : 'File a card'} onClose={() => setSheetOpen(false)} version={version}>
                {filingActions}
              </FileSheet>
            )}
          </div>
        </>
      )}
    </>
  )
}

/** A cabinet: name plate, drawer fronts, card tabs and the card on view. */
export function CabinetView({ catalogue, onLogout, version }: Props) {
  const { state } = catalogue
  const ready = state.status === 'ready' ? state : null
  const [inTypewriter, setInTypewriter] = useState<InTypewriter>(null)
  // The error slip for a logout that failed. It isn't the store's, because it also shows when the catalogue couldn't be loaded.
  const [notLoggedOut, setNotLoggedOut] = useState<{ text: string } | null>(null)
  useEffect(() => {
    if (!notLoggedOut) return
    const timer = setTimeout(() => setNotLoggedOut(null), ERROR_MS)
    return () => clearTimeout(timer)
  }, [notLoggedOut])
  const logOut = () => {
    setNotLoggedOut(null)
    onLogout().catch((error: unknown) => setNotLoggedOut({ text: `Not logged out: ${failureReason(error)}. You are still logged in.` }))
  }
  const phone = usePhone()
  const reducedMotion = useReducedMotion()
  const page = useRef<HTMLDivElement>(null)
  useKeepFocus(page, ready?.saving ?? false)
  const typing = inTypewriter !== null
  // When the typewriter is put away, what had the focus is gone: it goes to the card that lies there instead.
  const wasTyping = useRef(false)
  useEffect(() => {
    if (wasTyping.current && !typing) cardOnView(page.current)?.focus({ preventScroll: true })
    wasTyping.current = typing
  }, [typing])
  return (
    <div ref={page} className={['page', phone && 'phone', !reducedMotion && 'motion'].filter(Boolean).join(' ')}>
      <Header state={ready} catalogue={catalogue} typing={typing} onLogout={logOut} />
      {state.status === 'loading' && <p className="status" role="status">Opening the catalogue…</p>}
      {state.status === 'failed' && <NotLoaded onTryAgain={catalogue.tryAgain} />}
      {ready && !ready.cabinet && <p className="status">You have no cabinets yet: no Vikunja project with a kanban view.</p>}
      {ready?.cabinet && <OpenCabinet state={ready} catalogue={catalogue} phone={phone} inTypewriter={inTypewriter} onTypewriter={setInTypewriter} version={version} />}
      {!phone && <VersionLine version={version} />}
      <div className="slip-holder">
        {ready?.slip && (
          <p key={ready.slip.id} role={ready.slip.kind === 'error' ? 'alert' : 'status'} className={`slip slip-${ready.slip.kind}`}>
            {ready.slip.text}
          </p>
        )}
        {notLoggedOut && <p role="alert" className="slip slip-error">{notLoggedOut.text}</p>}
      </div>
    </div>
  )
}
