import { onView, type Catalogue, type CatalogueReady } from '../catalogue/store'
import { CardFront, EmptyCard } from './CardFront'
import { CardTabs } from './CardTabs'
import { FilePanel } from './FilePanel'

interface Props {
  catalogue: Catalogue
  onLogout(): void
}

const cardCount = (n: number) => (n === 1 ? '1 card' : `${n} cards`)

function Header({ state, catalogue, onLogout }: { state: CatalogueReady | null; catalogue: Catalogue; onLogout(): void }) {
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
function OpenCabinet({ state, catalogue }: { state: CatalogueReady; catalogue: Catalogue }) {
  const { drawer, card } = onView(state)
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
            onClick={() => catalogue.openDrawer(d.id)}
          >
            <span className="drw-label">{d.name}</span>
            <span className="drw-count">{cardCount(d.cards.length)}</span>
          </button>
        ))}
      </nav>
      {drawer && (
        <>
          <CardTabs cards={drawer.cards} current={card?.id ?? null} onPick={catalogue.goTo} />
          <div className="desk">
            <div className="card-column">
              <div className="card-stack">
                <div className="card-behind card-behind-2" aria-hidden="true" />
                <div className="card-behind card-behind-1" aria-hidden="true" />
                {card ? (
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
              {card && (
                <div className="card-nav">
                  <button type="button" className="btn" aria-label="Previous card" onClick={catalogue.previous}>‹ Previous</button>
                  <button type="button" className="btn" aria-label="Next card" onClick={catalogue.next}>Next ›</button>
                </div>
              )}
            </div>
            {card && (
              <FilePanel
                cabinets={state.cabinets.map((c) => ({
                  id: c.id,
                  name: c.name,
                  drawers: c.id === state.cabinet?.id && state.drawers ? state.drawers : (state.cabinetDrawers[c.id] ?? []),
                }))}
                where={{ cabinetId: state.cabinet!.id, drawerId: drawer.id }}
                withdrawalCabinetId={state.withdrawalCabinetId}
                onRefile={catalogue.refile}
                onWithdraw={catalogue.withdraw}
                saving={state.saving}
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
  return (
    <div className="page">
      <Header state={ready} catalogue={catalogue} onLogout={onLogout} />
      {state.status === 'loading' && <p className="status" role="status">Opening the catalogue…</p>}
      {state.status === 'failed' && <p className="status" role="alert">The catalogue could not be loaded from Vikunja.</p>}
      {ready && !ready.cabinet && <p className="status">You have no cabinets yet: no Vikunja project with a kanban view.</p>}
      {ready?.cabinet && <OpenCabinet state={ready} catalogue={catalogue} />}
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
