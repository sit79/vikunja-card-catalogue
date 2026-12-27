import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { Slip } from '../catalogue/store'

/**
 * The slips that say what just happened. While a sheet is open they are part of it: it lies on top of
 * the whole page, and a screen reader reads nothing beside it.
 */
export function Slips({ slips, sheet }: { slips: Slip[]; sheet: HTMLDialogElement | null }) {
  // The slip that has slid in, so that it doesn't again when a sheet opens under it or is put away.
  const [arrived, setArrived] = useState<Slip | null>(null)
  const holder = (
    <div className="slip-holder">
      {slips.map((slip) => (
        <p
          key={slip.id}
          role={slip.kind === 'error' ? 'alert' : 'status'}
          className={`slip slip-${slip.kind}${slip === arrived ? ' slip-arrived' : ''}`}
          onAnimationEnd={() => setArrived(slip)}
        >
          {slip.text}
        </p>
      ))}
    </div>
  )
  return sheet ? createPortal(holder, sheet) : holder
}
