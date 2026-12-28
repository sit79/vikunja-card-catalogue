import type { CatalogueReady } from '../catalogue/state'
import { CabinetSwitch } from './CabinetSwitch'
import { KNOB_NAME } from './Knob'
import { Sheet, type SheetRef } from './Sheet'
import { VersionLine } from './VersionLine'

/** The iPhone's cabinet sheet: the open cabinet's name plate, a button per cabinet and Log out; only Log out while there is no catalogue. */
export function CabinetSheet({ state, onOpenCabinet, onLogout, onClose, sheetRef, version }: {
  state: CatalogueReady | null
  onOpenCabinet(id: number): void
  onLogout(): void
  onClose(): void
  sheetRef: SheetRef
  version: string | null
}) {
  return (
    <Sheet name={KNOB_NAME} onClose={onClose} sheetRef={sheetRef} foot={<VersionLine version={version} />}>
      {state?.cabinet && (
        <div className="name-plate">
          <h2>{state.cabinet.name}</h2>
        </div>
      )}
      {state && <CabinetSwitch state={state} place="sheet" onOpen={onOpenCabinet} disabled={state.saving} />}
      {state?.cabinet && <hr className="file-panel-rule" />}
      <button type="button" className="btn" onClick={onLogout}>Log out</button>
    </Sheet>
  )
}
