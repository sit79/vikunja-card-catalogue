import { useId, type ReactNode } from 'react'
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
  retypeLabel: string
  /** Puts a blank card in the typewriter. */
  onTypeNew(): void
  /** Opens the Find sheet. */
  onFind(): void
  /** A change is on its way to Vikunja, or a card is in the typewriter: the buttons wait. */
  disabled: boolean
}

/** The desktop panel beside the card, with the filing actions. */
export function FilePanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="file-panel" aria-labelledby="file-panel-title">
      <h2 id="file-panel-title">{title}</h2>
      {children}
    </aside>
  )
}

/**
 * What can be done with the card on view: refile to any drawer of this cabinet, then of the other
 * cabinets; withdraw to the withdrawal cabinet, or restore a withdrawn card out of it; retype the
 * card; type a new one; find others.
 */
export function FilingActions({ cabinets, where, withdrawalCabinetId, onRefile, onWithdraw, onRetype, retypeLabel, onTypeNew, onFind, disabled }: Props) {
  const { groups, withdrawTo } = fileTargets(where, cabinets, withdrawalCabinetId)
  return (
    <>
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
        {retypeLabel}
      </button>
      <OtherActions onTypeNew={onTypeNew} onFind={onFind} disabled={disabled} />
    </>
  )
}

/** What doesn't concern the card on view: type a new one, find others. All that an empty drawer offers, as it has no card to file. */
export function OtherActions({ onTypeNew, onFind, disabled }: Pick<Props, 'onTypeNew' | 'onFind' | 'disabled'>) {
  return (
    <>
      <button type="button" className="btn" disabled={disabled} onClick={onTypeNew}>
        Type a new card
      </button>
      <button type="button" className="btn" aria-haspopup="dialog" disabled={disabled} onClick={onFind}>
        Find a card
      </button>
    </>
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
