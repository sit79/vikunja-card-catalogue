import { useId } from 'react'
import { fileTargets, type FileGroup } from '../catalogue/mapping'
import type { CabinetWithDrawers, Place } from '../catalogue/types'

interface Props {
  /** Every cabinet with its drawers, in the user's order. */
  cabinets: CabinetWithDrawers[]
  /** Where the card on view is. */
  where: Place
  withdrawalCabinetId: number | null
  onRefile(target: Place): void
  onWithdraw(): void
  /** Puts the card on view in the typewriter. */
  onRetype(): void
  /** Puts a blank card in the typewriter. */
  onTypeNew(): void
  /** A change is on its way to Vikunja, or a card is in the typewriter: the buttons wait. */
  disabled: boolean
}

/**
 * The desktop "File this card" panel beside the card: refile to any drawer of this cabinet, then of
 * the other cabinets; withdraw to the withdrawal cabinet, or restore a withdrawn card out of it;
 * retype the card; type a new one.
 */
export function FilePanel({ cabinets, where, withdrawalCabinetId, onRefile, onWithdraw, onRetype, onTypeNew, disabled }: Props) {
  const { groups, withdrawTo } = fileTargets(where, cabinets, withdrawalCabinetId)
  return (
    <aside className="file-panel" aria-labelledby="file-panel-title">
      <h2 id="file-panel-title">File this card</h2>
      {groups.map((g) => (
        <DrawerGroup key={g.cabinetId} group={g} onRefile={onRefile} disabled={disabled} />
      ))}
      {withdrawTo && (
        <button type="button" className="btn btn-red" disabled={disabled} onClick={onWithdraw}>
          Withdraw to “{withdrawTo.name}”
        </button>
      )}
      <hr className="file-panel-rule" />
      <button type="button" className="btn" disabled={disabled} onClick={onRetype}>
        Retype title & description
      </button>
      <TypeNewCard onTypeNew={onTypeNew} disabled={disabled} />
    </aside>
  )
}

/** What an empty drawer has instead of the File this card panel: there is no card to file, only a new one to type. */
export function NewCardPanel({ onTypeNew, disabled }: Pick<Props, 'onTypeNew' | 'disabled'>) {
  return (
    <aside className="file-panel" aria-labelledby="file-panel-title">
      <h2 id="file-panel-title">File a card</h2>
      <TypeNewCard onTypeNew={onTypeNew} disabled={disabled} />
    </aside>
  )
}

function TypeNewCard({ onTypeNew, disabled }: Pick<Props, 'onTypeNew' | 'disabled'>) {
  return (
    <button type="button" className="btn" disabled={disabled} onClick={onTypeNew}>
      Type a new card
    </button>
  )
}

function DrawerGroup({ group, onRefile, disabled }: { group: FileGroup; onRefile: Props['onRefile']; disabled: boolean }) {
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
            <button key={t.drawerId} type="button" className="btn" disabled={disabled} onClick={() => onRefile({ cabinetId: t.cabinetId, drawerId: t.drawerId })}>
              {t.name}
            </button>
          ),
        )}
      </div>
    </div>
  )
}
