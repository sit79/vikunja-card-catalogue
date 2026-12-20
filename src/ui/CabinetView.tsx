import type { CatalogueState } from '../catalogue/store'

interface Props {
  state: CatalogueState
  onLogout(): void
}

const cardCount = (n: number) => (n === 1 ? '1 card' : `${n} cards`)

/** A cabinet: its brass name plate and the row of drawer fronts. */
export function CabinetView({ state, onLogout }: Props) {
  return (
    <div className="page">
      <header className="cabinet-header">
        {state.status === 'ready' && state.cabinet && (
          <div className="name-plate">
            <h1>{state.cabinet.name}</h1>
          </div>
        )}
        <button type="button" className="btn btn-quiet" onClick={onLogout}>Log out</button>
      </header>
      {state.status === 'loading' && <p className="status" role="status">Opening the catalogue…</p>}
      {state.status === 'failed' && <p className="status" role="alert">The catalogue could not be loaded from Vikunja.</p>}
      {state.status === 'ready' && !state.cabinet && <p className="status">You have no cabinets yet: no Vikunja project with a kanban view.</p>}
      {state.status === 'ready' && state.cabinet && (
        <nav aria-label="Drawers" className="drawers">
          {state.drawers.map((d, i) => (
            <button key={d.id} type="button" className={i === 0 ? 'drw drw-open' : 'drw'} aria-current={i === 0 ? 'true' : undefined}>
              <span className="drw-label">{d.name}</span>
              <span className="drw-count">{cardCount(d.cards.length)}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}
