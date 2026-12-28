import { failureReason } from '../catalogue/failures'
import { cardCount, foundLine } from '../catalogue/mapping'
import { afterFinding, filingCabinets, onView, shownDrawers, type CatalogueReady, type Slip } from '../catalogue/state'
import { ERROR_MS, slip, type Catalogue } from '../catalogue/store'
import type { Card, Drawer, FindQuery, PencilNote, RelatedCard } from '../catalogue/types'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CabinetSheet } from './CabinetSheet'
import { CabinetSwitch } from './CabinetSwitch'
import { CardBack, NO_DRAFT, type PencilNoteDraft } from './CardBack'
import { CardFront, EmptyCard } from './CardFront'
import { CardTabs } from './CardTabs'
import { FilePanel, FilingActions, OtherActions } from './FilePanel'
import { FindSheet } from './FindSheet'
import { Knob } from './Knob'
import { NotLoaded } from './NotLoaded'
import { RetypeCard } from './RetypeCard'
import { Pile, usePile, type Place } from './Pile'
import { Sheet, type SheetRef } from './Sheet'
import { Slips } from './Slips'
import type { Direction, Swiping } from './useCardGestures'
import { cardOnView, useKeepFocus } from './useKeepFocus'
import { useHomeScreen, usePhone, useReducedMotion } from './useMedia'
import { PullLine } from './PullLine'
import { usePull } from './usePull'
import { useSheet } from './useSheet'
import { useSlashKey } from './useSlashKey'
import { useSunlight } from './useSunlight'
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
  /** Only found cards were shown when it was laid there. */
  filtered: boolean
}
const nameOnDesk = ({ drawer, card }: OnDesk) => (card ? `card ${card.id}` : `drawer ${drawer.id}`)

/** For the cards in the pile that aren't on view, one of which may still be under a finger. */
const NOT_SWIPING: Swiping = { onUncover() {}, onLetBack() {}, onSwipe() {} }

/** The name plate, where you are, the cabinets and Log out; on the iPhone only the first two, and only for a screen reader. */
function Header({ state, catalogue, phone, typing, onLogout }: { state: CatalogueReady | null; catalogue: Catalogue; phone: boolean; typing: boolean; onLogout(): void }) {
  const { drawer, position } = state ? onView(state) : { drawer: null, position: 0 }
  const n = drawer?.cards.length ?? 0
  const none = state?.found ? 'No card found' : 'Empty drawer'
  return (
    <header className={phone ? 'only-read-out' : 'cabinet-header'}>
      <div className="cabinet-title">
        {state?.cabinet && (
          <div className="name-plate">
            <h1>{state.cabinet.name}</h1>
          </div>
        )}
        {drawer && (
          <p className="where" data-testid="where">
            {drawer.name} drawer · {n ? `Card ${position + 1} of ${n}` : none}
          </p>
        )}
      </div>
      {!phone && (
        <div className="header-actions">
          {state && <CabinetSwitch state={state} place="header" onOpen={catalogue.openCabinet} disabled={state.saving || typing} />}
          <button type="button" className="btn btn-quiet" onClick={onLogout}>Log out</button>
        </div>
      )}
    </header>
  )
}

/** The open cabinet: drawer fronts, the open drawer's card tabs, the card on view and the buttons to browse. */
function OpenCabinet({ state, catalogue, phone, inTypewriter, onTypewriter, knob, sheetRef }: {
  state: CatalogueReady
  catalogue: Catalogue
  /** The iPhone layout: a bottom bar and a File sheet instead of the panel. */
  phone: boolean
  /** While something is in the typewriter, everything that would take it away waits until it is saved or cancelled. */
  inTypewriter: InTypewriter
  onTypewriter(inTypewriter: InTypewriter): void
  /** For the middle of the bottom bar. */
  knob: ReactNode
  /** Told which sheet is open. */
  sheetRef: SheetRef
}) {
  const typing = inTypewriter !== null
  const { drawer, card, position } = onView(state)
  // The card that is turned over, if any: going to another card shows its front.
  const [turnedId, setTurnedId] = useState<number | null>(null)
  const turned = card !== null && turnedId === card.id
  // Forgotten once it is left, so that it is front up too when the user comes back to it.
  if (turnedId !== null && !turned) setTurnedId(null)
  const filtered = state.found !== null
  /** The next or previous card, around the ends of the drawer; none for a drawer's only card. */
  const neighbour = (direction: Direction): (OnDesk & { card: Card }) | null => {
    if (!drawer || drawer.cards.length < 2) return null
    const { cards } = drawer
    return { drawer, card: cards[(position + direction + cards.length) % cards.length], turned: false, filtered }
  }
  const pile = usePile<OnDesk>({ top: drawer && { drawer, card, turned, filtered }, neighbour, idOf: nameOnDesk, otherwise: 1, covered: typing })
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
  const previous = () => {
    if (drawer && drawer.cards.length > 1) pile.go(-1)
    catalogue.previous()
  }
  /** Says that the card on view leaves to the right if the one that comes is before it in the open drawer, whether or not all its cards are shown. */
  const goingTo = (cardId: number) => {
    const cards = state.drawers?.find((d) => d.id === drawer?.id)?.cards ?? []
    const to = cards.findIndex((c) => c.id === cardId)
    if (to >= 0 && to < cards.findIndex((c) => c.id === card?.id)) pile.go(-1)
  }
  const pick = (cardId: number) => {
    goingTo(cardId)
    catalogue.goTo(cardId)
  }
  const lookUp = (related: RelatedCard) => {
    if (related.cabinetId === state.cabinet?.id) goingTo(related.id)
    setLookingUp(true)
    catalogue.lookUp(related)
  }
  // Counts the times cards were found or all shown again: the focus then goes to the card, as what had it may be gone.
  const [timesFound, setTimesFound] = useState(0)
  useEffect(() => {
    if (timesFound) cardOnView(stack.current)?.focus({ preventScroll: true })
  }, [timesFound])
  const find = (query: FindQuery) => {
    const cardId = afterFinding(state, query)?.cardId
    if (cardId) goingTo(cardId)
    setTimesFound((n) => n + 1)
    catalogue.find(query)
  }
  const showAll = () => {
    setTimesFound((n) => n + 1)
    catalogue.showAll()
  }
  // Pencil notes being typed, by card: kept here so that turning the card doesn't lose one.
  const [drafts, setDrafts] = useState<Record<number, PencilNoteDraft>>({})
  /** Puts the card on view or a new one in the typewriter. Saved or cancelled, the card on view is front up. */
  const putInTypewriter = (what: 'card' | 'new card') => {
    setTurnedId(null)
    onTypewriter(what)
  }
  const swiping: Swiping = {
    onUncover: pile.uncover,
    onLetBack: pile.letBack,
    onSwipe(direction, dragged) {
      const uncovered = neighbour(direction)
      if (!uncovered) return
      pile.go(direction, dragged)
      catalogue.goTo(uncovered.card.id)
    },
  }
  const fileSheet = useSheet(phone)
  const findSheet = useSheet(true)
  const waiting = state.saving || typing
  useSlashKey(!phone && !waiting && drawer !== null, findSheet.show)
  const drawers = shownDrawers(state)
  if (!state.drawers || !drawers) return <p className="status" role="status">Opening the cabinet…</p>

  const fileSheetTitle = card ? `File card #${card.number}` : 'File a card'
  const typeNew = fileSheet.closing(() => putInTypewriter('new card'))
  const openFindSheet = fileSheet.closing(findSheet.show)
  const filingActions = card && drawer && state.cabinet ? (
    <FilingActions
      cabinets={filingCabinets(state)}
      where={{ cabinetId: state.cabinet.id, drawerId: drawer.id }}
      withdrawalCabinetId={state.withdrawalCabinetId}
      onRefile={fileSheet.closing(catalogue.refile)}
      onWithdraw={fileSheet.closing(catalogue.withdraw)}
      onRetype={fileSheet.closing(() => putInTypewriter('card'))}
      retypeLabel={phone ? 'Retype card' : 'Retype title & description'}
      onTypeNew={typeNew}
      onFind={openFindSheet}
      disabled={waiting}
    />
  ) : (
    <OtherActions onTypeNew={typeNew} onFind={openFindSheet} disabled={waiting} />
  )
  const drawOnDesk = ({ drawer, card, turned, filtered }: OnDesk, place: Place) => {
    if (!card) return <EmptyCard drawerName={drawer.name} filtered={filtered} />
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
        {drawers.map((d) => (
          <button
            key={d.id}
            type="button"
            className={['drw', d.id === drawer?.id && 'drw-open', state.found && !d.cards.length && 'drw-none-found'].filter(Boolean).join(' ')}
            aria-current={d.id === drawer?.id ? 'true' : undefined}
            disabled={typing}
            onClick={() => catalogue.openDrawer(d.id)}
          >
            <span className="drw-label">{d.name}</span>
            <span className="drw-count">{cardCount(d.cards.length)}</span>
          </button>
        ))}
      </nav>
      {state.found && (
        <div className="found-line">
          <button type="button" className="found-by" aria-haspopup="dialog" disabled={waiting} onClick={findSheet.show}>
            {foundLine(state.found.query, drawers.reduce((n, d) => n + d.cards.length, 0))}
          </button>
          <button type="button" className="take-off" aria-label="Show all cards" disabled={waiting} onClick={showAll}>
            ×
          </button>
        </div>
      )}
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
                  <button type="button" className="btn" disabled={!card} onClick={turn}>{turned ? 'Front' : 'Turn'}</button>
                  {phone && knob}
                  {phone && <button type="button" className="btn" aria-haspopup="dialog" onClick={fileSheet.show}>File</button>}
                  <button type="button" className="btn" aria-label="Next card" disabled={!card} onClick={catalogue.next}>{phone ? '›' : 'Next ›'}</button>
                </div>
              )}
            </div>
            {!phone && <FilePanel title={card ? 'File this card' : 'File a card'}>{filingActions}</FilePanel>}
            {fileSheet.open && (
              <Sheet name={fileSheetTitle} onClose={fileSheet.close} sheetRef={sheetRef}>
                <h2>{fileSheetTitle}</h2>
                {filingActions}
              </Sheet>
            )}
            {findSheet.open && (
              <FindSheet
                cards={state.drawers.flatMap((d) => d.cards)}
                query={state.found?.query ?? null}
                onFind={findSheet.closing(find)}
                onShowAll={findSheet.closing(showAll)}
                onClose={findSheet.close}
                sheetRef={sheetRef}
              />
            )}
          </div>
        </>
      )}
    </>
  )
}

/** How long the page stays down after a pull at least: time to come to rest and be read. */
const SETTLING_MS = 800

/** A cabinet: name plate, drawer fronts, card tabs and the card on view. */
export function CabinetView({ catalogue, onLogout, version }: Props) {
  const { state } = catalogue
  const ready = state.status === 'ready' ? state : null
  const [inTypewriter, setInTypewriter] = useState<InTypewriter>(null)
  // The error slip for a logout that failed. It isn't the store's, because it also shows when the catalogue couldn't be loaded.
  const [notLoggedOut, setNotLoggedOut] = useState<Slip | null>(null)
  useEffect(() => {
    if (!notLoggedOut) return
    const timer = setTimeout(() => setNotLoggedOut(null), ERROR_MS)
    return () => clearTimeout(timer)
  }, [notLoggedOut])
  const logOut = () => {
    setNotLoggedOut(null)
    onLogout().catch((error: unknown) => setNotLoggedOut(slip('error', `Not logged out: ${failureReason(error)}. You are still logged in.`)))
  }
  const phone = usePhone()
  const cabinetSheet = useSheet(phone)
  /** The sheet that is open, for the slips to lie on. */
  const [sheetElement, setSheetElement] = useState<HTMLDialogElement | null>(null)
  const slips = [ready?.slip, notLoggedOut].filter((shown) => shown != null)
  const knobHadFocus = useRef(false)
  // Whether the cabinet sheet was opened from a knob that had the focus; a tap on an iPhone doesn't give it any.
  const focusBackToKnob = useRef(false)
  const openCabinetSheet = (knobFocused: boolean) => {
    focusBackToKnob.current = knobFocused
    cabinetSheet.show()
  }
  const reducedMotion = useReducedMotion()
  const page = useRef<HTMLDivElement>(null)
  useKeepFocus(page, ready?.saving ?? false)
  const homeScreen = useHomeScreen()
  // In Safari the page has a pull of its own. A cabinet that is being opened is being read anyway.
  const canPull = phone && homeScreen && ready !== null && ready.drawers !== null && !ready.saving && inTypewriter === null && sheetElement === null
  // Vikunja can answer before the page has settled: it stays down for a moment all the same, or it would jerk up.
  const [settling, setSettling] = useState(false)
  useEffect(() => {
    if (!settling) return
    const timer = setTimeout(() => setSettling(false), SETTLING_MS)
    return () => clearTimeout(timer)
  }, [settling])
  const pulled = usePull(page, canPull && !settling, () => {
    if (!reducedMotion) setSettling(true)
    catalogue.readAgain()
  })
  const readingAgain = phone && ((ready?.readingAgain ?? false) || settling)
  const sunlit = useSunlight(ready?.timesRead ?? 0, {
    canShine: phone && !reducedMotion && inTypewriter === null && sheetElement === null && ready !== null && ready.drawers !== null,
    reading: ready?.readingAgain ?? false,
    pageHeldDown: pulled !== null || readingAgain,
  })
  const knob = <Knob onOpen={openCabinetSheet} hadFocus={knobHadFocus} sunlit={sunlit} />
  // The browser gives the focus back to the knob that opened the sheet, but by then another may have taken its place.
  useEffect(() => {
    if (cabinetSheet.open || !focusBackToKnob.current) return
    focusBackToKnob.current = false
    if (document.activeElement === document.body) page.current?.querySelector<HTMLElement>('.knob')?.focus({ preventScroll: true })
  }, [cabinetSheet.open])
  const typing = inTypewriter !== null
  // When the typewriter is put away, what had the focus is gone: it goes to the card that lies there instead.
  const wasTyping = useRef(false)
  useEffect(() => {
    if (wasTyping.current && !typing) cardOnView(page.current)?.focus({ preventScroll: true })
    wasTyping.current = typing
  }, [typing])
  return (
    <div ref={page} className={['page', phone && 'phone', homeScreen && 'home-screen', !reducedMotion && 'motion', pulled && 'pulled', readingAgain && 'reading-again'].filter(Boolean).join(' ')}>
      {phone && <PullLine text={readingAgain ? 'Reading the drawers…' : pulled && (pulled === 'far enough' ? 'Let go to read again' : 'Pull to read again')} />}
      <Header state={ready} catalogue={catalogue} phone={phone} typing={typing} onLogout={logOut} />
      {state.status === 'loading' && <p className="status" role="status">Opening the catalogue…</p>}
      {state.status === 'failed' && <NotLoaded onTryAgain={catalogue.tryAgain} />}
      {ready && !ready.cabinet && <p className="status">You have no cabinets yet: no Vikunja project with a kanban view.</p>}
      {ready?.cabinet && <OpenCabinet state={ready} catalogue={catalogue} phone={phone} inTypewriter={inTypewriter} onTypewriter={setInTypewriter} knob={knob} sheetRef={setSheetElement} />}
      {phone && !typing && !(ready && onView(ready).drawer) && <div className="knob-alone">{knob}</div>}
      {!phone && <VersionLine version={version} />}
      {cabinetSheet.open && (
        <CabinetSheet
          state={ready}
          onOpenCabinet={cabinetSheet.closing(catalogue.openCabinet)}
          onLogout={cabinetSheet.closing(logOut)}
          onClose={cabinetSheet.close}
          sheetRef={setSheetElement}
          version={version}
        />
      )}
      <Slips slips={slips} sheet={sheetElement} />
    </div>
  )
}
