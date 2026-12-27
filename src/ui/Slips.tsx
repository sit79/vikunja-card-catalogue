import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { Slip } from '../catalogue/store'

/**
 * The slips that say what just happened. While a sheet is open they are part of it: it lies on top of
 * the whole page, and a screen reader reads nothing beside it.
 */
export function Slips({ slips, sheet }: { slips: Slip[]; sheet: HTMLDialogElement | null }) {
  // The slips that have slid in, so that they don't again when a sheet opens under them or is put away.
  const [arrived, setArrived] = useState<Slip[]>([])
  const holder = (
    <div className="slip-holder">
      {slips.map((slip) => (
        <p
          key={slip.id}
          role={slip.kind === 'error' ? 'alert' : 'status'}
          className={`slip slip-${slip.kind}${arrived.includes(slip) ? ' slip-arrived' : ''}`}
          onAnimationEnd={() => setArrived((before) => [...before.filter((s) => slips.includes(s)), slip])}
        >
          {slip.text}
        </p>
      ))}
    </div>
  )
  return sheet ? createPortal(holder, sheet) : holder
}
