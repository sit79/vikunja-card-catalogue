import { useId } from 'react'
import { fileTargets, type FileGroup } from '../catalogue/mapping'

interface Props {
  /** Every cabinet with its drawers, in the user's order. */
  cabinets: { id: number; name: string; drawers: { id: number; name: string }[] }[]
  /** Where the card on view is. */
  where: { cabinetId: number; drawerId: number }
  withdrawalCabinetId: number | null
  onRefile(target: { cabinetId: number; drawerId: number }): void
  onWithdraw(): void
  /** A change is on its way to Vikunja: the buttons wait. */
  saving: boolean
}

/**
 * The desktop "File this card" panel beside the card: refile to any drawer of this cabinet, then of
 * the other cabinets; withdraw to the withdrawal cabinet, or restore a withdrawn card out of it.
 */
export function FilePanel({ cabinets, where, withdrawalCabinetId, onRefile, onWithdraw, saving }: Props) {
  const { groups, withdrawTo } = fileTargets(where, cabinets, withdrawalCabinetId)
  return (
    <aside className="file-panel" aria-labelledby="file-panel-title">
      <h2 id="file-panel-title">File this card</h2>
      {groups.map((g) => (
        <DrawerGroup key={g.cabinetId} group={g} onRefile={onRefile} saving={saving} />
      ))}
      {withdrawTo && (
        <button type="button" className="btn btn-red" disabled={saving} onClick={onWithdraw}>
          Withdraw to “{withdrawTo.name}”
        </button>
      )}
    </aside>
  )
}

function DrawerGroup({ group, onRefile, saving }: { group: FileGroup; onRefile: Props['onRefile']; saving: boolean }) {
  const headingId = useId()
  return (
    <div role="group" aria-labelledby={headingId} className="file-group">
      <p id={headingId} className="file-panel-heading">
        {group.verb} to a drawer in “{group.cabinetName}”
      </p>
      <div className="file-targets">
        {group.targets.map((t) =>
          t.here ? (
            <button key={t.drawerId} type="button" className="btn btn-here" aria-disabled="true">
              {t.name} · here
            </button>
          ) : (
            <button key={t.drawerId} type="button" className="btn" disabled={saving} onClick={() => onRefile({ cabinetId: t.cabinetId, drawerId: t.drawerId })}>
              {t.name}
            </button>
          ),
        )}
      </div>
    </div>
  )
}
