import type { CatalogueReady } from '../catalogue/store'

const LOOKS = {
  /** Side by side, in the desktop header. */
  header: { group: 'cabinet-switch', button: 'seg', open: 'seg seg-current' },
  /** Large ones below each other, in the cabinet sheet. */
  sheet: { group: 'cabinet-choice', button: 'btn', open: 'btn btn-current' },
}

/** A button per cabinet, the open one marked; nothing if there is only one. */
export function CabinetSwitch({ state, place, onOpen, disabled }: {
  state: CatalogueReady
  place: keyof typeof LOOKS
  onOpen(id: number): void
  disabled: boolean
}) {
  if (state.cabinets.length < 2) return null
  const look = LOOKS[place]
  return (
    <div role="group" aria-label="Cabinets" className={look.group}>
      {state.cabinets.map((c) => {
        const open = c.id === state.cabinet?.id
        return (
          <button key={c.id} type="button" className={open ? look.open : look.button} aria-pressed={open} disabled={disabled} onClick={() => onOpen(c.id)}>
            {c.name}
          </button>
        )
      })}
    </div>
  )
}
