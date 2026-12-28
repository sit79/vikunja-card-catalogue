/** Filing cards: refiling, withdrawing and restoring them. */
import type { VikunjaClient } from '../vikunja/client'
import { halfDoneSlip, type Changes } from './changes'
import { halfDone, trying } from './failures'
import { cardAfterRefile } from './mapping'
import { onView, withBuckets } from './state'
import type { Cabinet, Place } from './types'

/** How a filing is worded: into the withdrawal cabinet, out of it, or anywhere else. */
const FILING = {
  withdraw: { verb: 'Withdrawn', failure: 'Card not withdrawn' },
  restore: { verb: 'Restored', failure: 'Card not restored' },
  refile: { verb: 'Refiled', failure: 'Card not refiled' },
} as const

export function createFiling(client: VikunjaClient, { ready, changeCard }: Changes) {
  /**
   * Files the card on view into a drawer of a cabinet (`drawer` null: the cabinet's default drawer).
   * Within the cabinet that is a bucket move. Into another cabinet the card changes project, which
   * puts it in that cabinet's default drawer (a done card: its done drawer) with a new number, and
   * then moves to the drawer if it is another one. Then the drawers are read again so that counts, order, numbers and done are Vikunja's.
   */
  const fileCard = (to: Cabinet, drawer: { id: number; name: string } | null) => {
    const state = ready()
    if (!state || !state.cabinet) return
    const cabinet = state.cabinet
    const { drawer: from, card: onViewCard } = onView(state)
    if (!from || !onViewCard || (to.id === cabinet.id && (!drawer || drawer.id === from.id))) return
    // Where Vikunja puts a card that changes cabinet (checked on a test card): the default drawer,
    // or the done drawer if the card is done and the cabinet has one.
    const done = state.buckets?.some((b) => b.tasks?.some((t) => t.id === onViewCard.id && t.done)) ?? false
    const landingId = (done && to.view.done_bucket_id) || to.view.default_bucket_id
    const landing = state.cabinetDrawers[to.id]?.find((d) => d.id === landingId) ?? { id: landingId, name: to.name }
    const kind = to.id === state.withdrawalCabinetId ? 'withdraw' : cabinet.id === state.withdrawalCabinetId ? 'restore' : 'refile'
    const { verb, failure } = FILING[kind]
    /** Where the card went, as the slip says it: the cabinet's name when it changed cabinet. */
    const placeName = (d: { name: string }) => (kind === 'withdraw' ? to.name : to.id === cabinet.id ? d.name : `${to.name} › ${d.name}`)
    const target = drawer ?? landing
    void changeCard(
      async (card) => {
        const progress = halfDone()
        let filedIn = target
        if (to.id === cabinet.id) {
          await trying('change this card', client.moveToBucket(cabinet.id, cabinet.view.id, target.id, card.id))
        } else {
          await trying('change this card', client.patchTask(card.id, { project_id: to.id }))
          const move = () => trying('change this card', client.moveToBucket(to.id, to.view.id, target.id, card.id))
          if (target.id !== landing.id && !(await progress.attempt(`not into ${target.name}`, move))) filedIn = landing
        }
        // The next one shown, or, after the last found card in the drawer, the one that lies behind it once all are shown again.
        const next = cardAfterRefile(from.cards, card.id) ?? cardAfterRefile(state.drawers?.find((d) => d.id === from.id)?.cards ?? [], card.id)
        // Read the drawers again so that counts, order and done are Vikunja's.
        const read = await progress.attempt('the drawers couldn’t be read again', () => trying('open this cabinet', client.bucketsWithTasks(cabinet.id, cabinet.view.id)))
        return {
          apply: (s) => {
            if (!read || s.cabinet?.id !== cabinet.id) return s
            // Bring the next card forward only if the refiled card is still on view; if the user moved
            // on meanwhile (another card or drawer), they stay where they went.
            const stillOnIt = s.drawerId === from.id && s.cardId === card.id
            return { ...withBuckets(s, read.answer), cardId: stillOnIt ? next : s.cardId }
          },
          slip: halfDoneSlip(progress.slipText(`${verb} to ${placeName(filedIn)}`)),
        }
      },
      { confirmation: `${verb} to ${placeName(target)}.`, failure },
    )
  }

  const refile = ({ cabinetId, drawerId }: Place) => {
    const state = ready()
    if (!state) return
    const to = state.cabinets.find((c) => c.id === cabinetId)
    const drawer = state.cabinetDrawers[cabinetId]?.find((d) => d.id === drawerId)
    if (to && drawer) fileCard(to, drawer)
  }

  const withdraw = () => {
    const state = ready()
    if (!state) return
    const to = state.cabinets.find((c) => c.id === state.withdrawalCabinetId)
    if (to) fileCard(to, null)
  }

  return { refile, withdraw }
}
