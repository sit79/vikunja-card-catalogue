/** The catalogue store: app state and actions on top of the Vikunja client and the mapping. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { TaskChanges, VikunjaClient } from '../vikunja/client'
import type { AttachmentRef, Bucket, Task } from '../vikunja/types'
import { cardAfterRefile, checklist, failureReason, isCabinet, kanbanView, PRIORITY_NAMES, toDrawer, toggleChecklistItem as withItemToggled } from './mapping'
import type { Cabinet, Card, Drawer } from './types'

export interface CatalogueReady {
  status: 'ready'
  cabinets: Cabinet[]
  /** The user's withdrawal cabinet, by project id; null when they have none. */
  withdrawalCabinetId: number | null
  cabinet: Cabinet | null
  /** The cabinet's buckets with their tasks as Vikunja last returned them; null while they are being read. */
  buckets: Bucket[] | null
  /** The cabinet's drawers, made from `buckets`; null while they are being read. */
  drawers: Drawer[] | null
  /** The open drawer and the card on view, by id: positions shift when cards are refiled. */
  drawerId: number | null
  cardId: number | null
  /** A change is on its way to Vikunja; the card stays as it is until Vikunja accepts it. */
  saving: boolean
  slip: Slip | null
}

/** The paper slip: a confirmation for 2.8 seconds, or an error when Vikunja refused or couldn't be reached. */
export interface Slip {
  id: number
  kind: 'confirmation' | 'error'
  text: string
}

export const CONFIRMATION_MS = 2800
export const ERROR_MS = 6000

export type CatalogueState = { status: 'loading' } | { status: 'failed'; error: unknown } | CatalogueReady

export interface Catalogue {
  state: CatalogueState
  openCabinet(id: number): void
  openDrawer(id: number): void
  next(): void
  previous(): void
  goTo(cardId: number): void
  /** Refiles the card on view to another drawer of this cabinet; the next card in the drawer comes forward. */
  refile(drawerId: number): void
  /** Sets the priority of the card on view (0 Unset … 5 DO NOW). */
  setPriority(value: number): void
  /**
   * Ticks or unticks a checklist item of the card on view, by its position among the card's items.
   * `text` is the item's text as shown, so a click never ticks a different item than the one it named.
   */
  toggleChecklistItem(index: number, text: string): void
  loadAttachment: LoadAttachment
}

/** Downloads a card's attachment, such as an image in its description. */
export type LoadAttachment = (ref: AttachmentRef) => Promise<Blob>

/**
 * Which project is a user's withdrawal cabinet. For now it comes from deploy-time configuration
 * (username → project id); a later version reads it from the user's Vikunja settings instead.
 */
export type WithdrawalCabinetSetting = (username: string) => number | null | Promise<number | null>

export const noWithdrawalCabinet: WithdrawalCabinetSetting = () => null

/** The open drawer and the card on view, with the card's position in the drawer. */
export function onView(state: CatalogueReady): { drawer: Drawer | null; card: Card | null; position: number } {
  const drawer = state.drawers?.find((d) => d.id === state.drawerId) ?? state.drawers?.[0] ?? null
  const cards = drawer?.cards ?? []
  const found = cards.findIndex((c) => c.id === state.cardId)
  const position = found >= 0 ? found : 0
  return { drawer, card: cards[position] ?? null, position }
}

/** Opens a drawer at its first card. */
function atDrawer(drawer: Drawer | undefined) {
  return { drawerId: drawer?.id ?? null, cardId: drawer?.cards[0]?.id ?? null }
}

/** The state with a freshly read cabinet's buckets, its first drawer open at its first card. */
function openedAt(s: CatalogueReady, buckets: Bucket[]): CatalogueReady {
  const ready = withBuckets(s, buckets)
  return { ...ready, ...atDrawer(ready.drawers![0]) }
}

/** The state with these buckets and the drawers made from them. */
function withBuckets(s: CatalogueReady, buckets: Bucket[]): CatalogueReady {
  const cabinet = s.cabinet!
  return { ...s, buckets, drawers: buckets.map((b) => toDrawer(b, cabinet, cabinet.id === s.withdrawalCabinetId)) }
}

/**
 * The buckets with one task replaced by the task Vikunja returned. A change to a card's fields
 * never changes its comments, so the task keeps the ones read with the drawers, whatever the reply holds.
 */
function withTask(buckets: Bucket[], saved: Task): Bucket[] {
  return buckets.map((b) => ({
    ...b,
    tasks: b.tasks?.map((t) => (t.id === saved.id ? { ...saved, comments: t.comments } : t)) ?? null,
  }))
}

/** What Vikunja accepted: how to show it, and a slip other than the usual confirmation if need be. */
interface Accepted {
  apply(s: CatalogueReady): CatalogueReady
  slip?: Slip
}

let slipCount = 0
const slip = (kind: Slip['kind'], text: string): Slip => ({ id: ++slipCount, kind, text })

export function useCatalogue(
  client: VikunjaClient,
  onSessionEnded: (error: unknown) => boolean,
  withdrawalCabinet: WithdrawalCabinetSetting,
): Catalogue {
  const [state, setState] = useState<CatalogueState>({ status: 'loading' })
  const live = useRef(true)

  const fail = useCallback(
    (error: unknown) => {
      if (live.current && !onSessionEnded(error)) setState({ status: 'failed', error })
    },
    [onSessionEnded],
  )

  useEffect(() => {
    live.current = true
    ;(async () => {
      const [projects, user] = await Promise.all([client.listProjects(), client.currentUser()])
      const withdrawalCabinetId = await withdrawalCabinet(user.username)
      const cabinets: Cabinet[] = projects.filter(isCabinet).map((p) => {
        const { id, default_bucket_id, done_bucket_id } = kanbanView(p)!
        return { id: p.id, name: p.title, view: { id, default_bucket_id, done_bucket_id } }
      })
      const cabinet = cabinets[0] ?? null
      const buckets = cabinet ? await client.bucketsWithTasks(cabinet.id, cabinet.view.id) : []
      if (!live.current) return
      const empty: CatalogueReady = {
        status: 'ready', cabinets, withdrawalCabinetId, cabinet, buckets: null, drawers: null, drawerId: null, cardId: null, saving: false, slip: null,
      }
      setState(openedAt(empty, buckets))
    })().catch(fail)
    return () => {
      live.current = false
    }
  }, [client, fail, withdrawalCabinet])

  const update = useCallback((change: (s: CatalogueReady) => CatalogueReady) => {
    setState((s) => (s.status === 'ready' ? change(s) : s))
  }, [])

  const openCabinet = useCallback(
    (id: number) => {
      if (state.status !== 'ready') return
      const cabinet = state.cabinets.find((c) => c.id === id)
      if (!cabinet || cabinet.id === state.cabinet?.id) return
      update((s) => ({ ...s, cabinet, buckets: null, drawers: null, drawerId: null, cardId: null }))
      client.bucketsWithTasks(cabinet.id, cabinet.view.id).then(
        (buckets) =>
          live.current &&
          update((s) => {
            return s.cabinet?.id === id ? openedAt(s, buckets) : s
          }),
        fail,
      )
    },
    [client, fail, state, update],
  )

  const openDrawer = useCallback(
    (id: number) => update((s) => ({ ...s, ...atDrawer(s.drawers?.find((d) => d.id === id)) })),
    [update],
  )

  /** Moves by `step` cards, wrapping around at both ends of the drawer. */
  const move = useCallback(
    (step: number) =>
      update((s) => {
        const { drawer, position } = onView(s)
        const cards = drawer?.cards ?? []
        return cards.length ? { ...s, cardId: cards[(position + step + cards.length) % cards.length].id } : s
      }),
    [update],
  )

  const next = useCallback(() => move(1), [move])
  const previous = useCallback(() => move(-1), [move])
  const goTo = useCallback((cardId: number) => update((s) => ({ ...s, cardId })), [update])

  // A slip goes away by itself: a confirmation after 2.8 seconds, an error a little later.
  const slipShown = state.status === 'ready' ? state.slip : null
  useEffect(() => {
    if (!slipShown) return
    const timer = setTimeout(
      () => update((s) => (s.slip?.id === slipShown.id ? { ...s, slip: null } : s)),
      slipShown.kind === 'confirmation' ? CONFIRMATION_MS : ERROR_MS,
    )
    return () => clearTimeout(timer)
  }, [slipShown, update])

  /**
   * Sends a change of the card on view to Vikunja. Nothing on screen changes until Vikunja has
   * accepted it; then `send`'s result applies Vikunja's answer and a confirmation slip shows. If
   * Vikunja refuses or can't be reached, an error slip says why and the card stays as it is.
   */
  const changeCard = useCallback(
    (send: (card: Card) => Promise<Accepted>, slips: { confirmation: string; failure: string }) => {
      if (state.status !== 'ready' || state.saving) return
      const { card } = onView(state)
      if (!card) return
      update((s) => ({ ...s, saving: true }))
      send(card).then(
        (accepted) =>
          live.current &&
          update((s) => ({ ...accepted.apply(s), saving: false, slip: accepted.slip ?? slip('confirmation', slips.confirmation) })),
        (error: unknown) => {
          if (!live.current || onSessionEnded(error)) return
          update((s) => ({ ...s, saving: false, slip: slip('error', `${slips.failure}: ${failureReason(error)}.`) }))
        },
      )
    },
    [onSessionEnded, state, update],
  )

  /** Changes some of the card's fields; the card is rebuilt from the task Vikunja returns. */
  const saveCard = useCallback(
    (changes: TaskChanges, slips: { confirmation: string; failure: string }) =>
      changeCard(async (card) => {
        const saved = await client.patchTask(card.id, changes)
        return { apply: (s) => (s.buckets ? withBuckets(s, withTask(s.buckets, saved)) : s) }
      }, slips),
    [changeCard, client],
  )

  const refile = useCallback(
    (drawerId: number) => {
      if (state.status !== 'ready' || !state.cabinet) return
      const { drawer } = onView(state)
      const target = state.drawers?.find((d) => d.id === drawerId)
      if (!drawer || !target || target.id === drawer.id) return
      const cabinet = state.cabinet
      changeCard(
        async (card) => {
          await client.moveToBucket(cabinet.id, cabinet.view.id, target.id, card.id)
          const next = cardAfterRefile(drawer.cards, card.id)
          // Read the drawers again so that counts, order and done are Vikunja's.
          let buckets: Bucket[]
          try {
            buckets = await client.bucketsWithTasks(cabinet.id, cabinet.view.id)
          } catch (error) {
            if (onSessionEnded(error)) throw error
            return {
              apply: (s) => s,
              slip: slip('error', `Refiled to ${target.name}, but the drawers couldn’t be read again: ${failureReason(error)}.`),
            }
          }
          return {
            apply: (s) => {
              if (s.cabinet?.id !== cabinet.id) return s
              // Bring the next card forward only if the refiled card is still on view; if the user moved
              // on meanwhile (another card or drawer), they stay where they went.
              const stillOnIt = s.drawerId === drawer.id && s.cardId === card.id
              return { ...withBuckets(s, buckets), cardId: stillOnIt ? next : s.cardId }
            },
          }
        },
        { confirmation: `Refiled to ${target.name}.`, failure: 'Card not refiled' },
      )
    },
    [changeCard, client, onSessionEnded, state],
  )

  const setPriority = useCallback(
    (value: number) =>
      saveCard({ priority: value }, { confirmation: `Priority set to ${PRIORITY_NAMES[value]}.`, failure: 'Priority not changed' }),
    [saveCard],
  )

  const toggleChecklistItem = useCallback(
    (index: number, text: string) => {
      if (state.status !== 'ready' || state.saving) return
      const { card } = onView(state)
      if (!card) return
      const item = checklist(card.description).items[index]
      const description = withItemToggled(card.description, index)
      if (!item || item.text !== text || description === card.description) {
        update((s) => ({ ...s, slip: slip('error', 'Checklist not changed: this checklist can’t be ticked here; tick it in Vikunja.') }))
        return
      }
      saveCard({ description }, { confirmation: `${item.checked ? 'Unticked' : 'Ticked'} “${item.text}”.`, failure: 'Checklist not changed' })
    },
    [saveCard, state, update],
  )

  const loadAttachment = useCallback(
    (ref: AttachmentRef) =>
      client.attachment(ref).catch((error: unknown) => {
        onSessionEnded(error)
        throw error
      }),
    [client, onSessionEnded],
  )

  return { state, openCabinet, openDrawer, next, previous, goTo, refile, setPriority, toggleChecklistItem, loadAttachment }
}
