/** Opening the catalogue: reading everything, reading it again, opening a cabinet, and looking up a related card. */
import { VikunjaError, type VikunjaClient } from '../vikunja/client'
import type { Bucket } from '../vikunja/types'
import { slip, type Changes } from './changes'
import { CardNotFoundError, failureReason, trying, unlessItFails } from './failures'
import { isCabinet, kanbanView } from './mapping'
import { atCard, openedAt, withReadAgain, type CatalogueReady, type Read } from './state'
import type { Cabinet, RelatedCard } from './types'

/**
 * Which project is a user's withdrawal cabinet. For now it comes from deploy-time configuration
 * (username → project id); a later version reads it from the user's Vikunja settings instead.
 */
export type WithdrawalCabinetSetting = (username: string) => number | null | Promise<number | null>

export const noWithdrawalCabinet: WithdrawalCabinetSetting = () => null

export function createOpening(client: VikunjaClient, withdrawalCabinet: WithdrawalCabinetSetting, { ready, set, update, whenAnswered, startOpening }: Changes) {
  /** Reads everything, with the cards of the cabinet with this id, or of the first one if there is none. */
  const readEverything = async (cabinetId?: number): Promise<Read> => {
    const [projects, user] = await Promise.all([client.listProjects(), client.currentUser()])
    const withdrawalCabinetId = await withdrawalCabinet(user.username)
    const cabinets: Cabinet[] = projects.filter(isCabinet).map((p) => {
      const { id, default_bucket_id, done_bucket_id } = kanbanView(p)!
      return { id: p.id, name: p.title, view: { id, default_bucket_id, done_bucket_id } }
    })
    const cabinet = cabinets.find((c) => c.id === cabinetId) ?? cabinets[0] ?? null
    const [buckets, drawerLists] = await Promise.all([
      cabinet ? client.bucketsWithTasks(cabinet.id, cabinet.view.id) : [],
      // A cabinet whose drawers can't be listed is simply not offered in the File panel, or keeps the ones known from before.
      Promise.all(cabinets.map((c) => unlessItFails(() => client.buckets(c.id, c.view.id)))),
    ])
    const cabinetDrawers = Object.fromEntries(cabinets.flatMap((c, i) => {
      const buckets = drawerLists[i]
      return buckets ? [[c.id, buckets.map((b) => ({ id: b.id, name: b.title }))]] : []
    }))
    return { userId: user.id, cabinets, withdrawalCabinetId, cabinetDrawers, cabinet, buckets }
  }

  const open = () => {
    startOpening()
    set({ status: 'loading' })
    const opened = readEverything().then(({ buckets, ...read }) => {
      const empty: CatalogueReady = {
        status: 'ready', ...read, buckets: null, drawers: null, drawerId: null, cardId: null, found: null, saving: false, readingAgain: false, pencilNoteSaves: 0, timesRead: 1, slip: null,
      }
      return openedAt(empty, buckets)
    })
    void whenAnswered(opened, set, (error) => set({ status: 'failed', error }))
  }

  // The last place whose drawers were read: where the user returns to if another cabinet can't be opened.
  let lastPlace: Pick<CatalogueReady, 'cabinet' | 'buckets' | 'drawers' | 'drawerId' | 'cardId' | 'found'> | null = null
  // Counts the cabinets left for another, so that only the answer for the last one picked counts.
  let departures = 0

  /**
   * Leaves the cabinet on view for one that has to be read first, and opens it at a card if one is given. If it
   * can't be read, the place the user left comes back, with an error slip.
   */
  const leaveFor = (cabinet: Cabinet, read: () => Promise<{ cabinet: Cabinet; buckets: Bucket[] }>, failure: (error: unknown) => string, atCardId?: number) => {
    const state = ready()
    if (!state) return
    if (state.drawers) {
      const { buckets, drawers, drawerId, cardId, found } = state
      lastPlace = { cabinet: state.cabinet, buckets, drawers, drawerId, cardId, found }
    }
    const departure = ++departures
    update((s) => ({ ...s, cabinet, buckets: null, drawers: null, drawerId: null, cardId: null, found: null }))
    void whenAnswered(
      read(),
      ({ cabinet, buckets }) => {
        if (departure === departures) update((s) => openedAt({ ...s, cabinet }, buckets, atCardId))
      },
      (error) => {
        if (departure === departures) update((s) => ({ ...s, ...lastPlace, slip: slip('error', failure(error)) }))
      },
    )
  }

  const readAgain = () => {
    // While a cabinet is being opened, its drawers are being read anyway.
    const state = ready()
    if (!state || state.saving || !state.drawers) return
    update((s) => ({ ...s, saving: true, readingAgain: true }))
    const done = { saving: false, readingAgain: false }
    void whenAnswered(
      trying('open this cabinet', readEverything(state.cabinet?.id)),
      (read) => update((s) => ({ ...withReadAgain(s, read), ...done })),
      (error) => update((s) => ({ ...s, ...done, slip: slip('error', `Drawers not read again: ${failureReason(error)}.`) })),
    )
  }

  const openCabinet = (id: number) => {
    const state = ready()
    if (!state) return
    const cabinet = state.cabinets.find((c) => c.id === id)
    if (!cabinet || cabinet.id === state.cabinet?.id) return
    leaveFor(
      cabinet,
      async () => ({ cabinet, buckets: await trying('open this cabinet', client.bucketsWithTasks(cabinet.id, cabinet.view.id)) }),
      (error) => `Cabinet “${cabinet.name}” not opened: ${failureReason(error)}.`,
    )
  }

  const lookUp = (related: RelatedCard) => {
    const state = ready()
    if (!state || state.saving || !state.cabinet || !state.drawers) return
    const here = state.cabinet
    // The see-also can be newer than the drawers: then a copy in them is not where the card is.
    const place = related.cabinetId === here.id && atCard(state.drawers, related.id)
    if (place) return update((s) => ({ ...s, ...place, found: s.found?.cardIds.has(related.id) ? s.found : null }))

    const refusedWith = (error: unknown, status: number) => error instanceof VikunjaError && error.status === status
    /** The cabinet's buckets if the card is in one of them; null if it isn't, or if the cabinet is gone, which says nothing about the card. */
    const holding = async (cabinet: Cabinet) => {
      const buckets = await client.bucketsWithTasks(cabinet.id, cabinet.view.id).catch((error: unknown) => {
        if (refusedWith(error, 404)) return []
        throw error
      })
      return buckets.some((b) => b.tasks?.some((t) => t.id === related.id)) ? { cabinet, buckets } : null
    }
    // In another cabinet, unless it was only just found out that the card is in this one.
    const expected = state.cabinets.find((c) => c.id === related.cabinetId && c.id !== here.id)
    const find = async () => {
      try {
        const asExpected = expected && (await holding(expected))
        if (asExpected) return asExpected
      } catch (error) {
        // That cabinet is closed to the user, but the card may be elsewhere by now.
        if (!refusedWith(error, 403)) throw error
      }
      // It was moved in Vikunja since the see-also was read.
      const { project_id } = await client.task(related.id)
      const now = state.cabinets.find((c) => c.id === project_id)
      const found = now && (await holding(now))
      if (!found) throw new CardNotFoundError()
      return found
    }
    leaveFor(expected ?? here, () => trying('look up this card', find()), (error) => `Card ${related.name} not looked up: ${failureReason(error)}.`, related.id)
  }

  return { open, readAgain, openCabinet, lookUp }
}
