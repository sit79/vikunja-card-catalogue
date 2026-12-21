import { fileTargets } from '../catalogue/mapping'
import type { Cabinet, Drawer } from '../catalogue/types'

interface Props {
  cabinet: Cabinet
  drawers: Drawer[]
  /** The drawer the card on view is in. */
  current: number
  onRefile(drawerId: number): void
  /** A change is on its way to Vikunja: the buttons wait. */
  saving: boolean
}

/** The desktop "File this card" panel beside the card: refile to any drawer of this cabinet. */
export function FilePanel({ cabinet, drawers, current, onRefile, saving }: Props) {
  return (
    <aside className="file-panel" aria-labelledby="file-panel-title">
      <h2 id="file-panel-title">File this card</h2>
      <p className="file-panel-heading">Refile to a drawer in “{cabinet.name}”</p>
      <div className="file-targets">
        {fileTargets(drawers, current).map((t) =>
          t.here ? (
            <button key={t.drawerId} type="button" className="btn btn-here" aria-disabled="true">
              {t.name} · here
            </button>
          ) : (
            <button key={t.drawerId} type="button" className="btn" disabled={saving} onClick={() => onRefile(t.drawerId)}>
              {t.name}
            </button>
          ),
        )}
      </div>
    </aside>
  )
}
