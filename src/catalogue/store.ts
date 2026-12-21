/** The catalogue store: app state and actions on top of the Vikunja client and the mapping. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { VikunjaClient } from '../vikunja/client'
import { isCabinet, kanbanView, toDrawer } from './mapping'
import type { Cabinet, Card, Drawer } from './types'

export interface CatalogueReady {
  status: 'ready'
  cabinets: Cabinet[]
  cabinet: Cabinet | null
  /** The cabinet's drawers; null while they are being read. */
  drawers: Drawer[] | null
  /** The open drawer and the card on view, by id: positions shift when cards are refiled. */
  drawerId: number | null
  cardId: number | null
}

export type CatalogueState = { status: 'loading' } | { status: 'failed'; error: unknown } | CatalogueReady

export interface Catalogue {
  state: CatalogueState
  openCabinet(id: number): void
  openDrawer(id: number): void
  next(): void
  previous(): void
  goTo(cardId: number): void
}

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

async function readDrawers(client: VikunjaClient, cabinet: Cabinet): Promise<Drawer[]> {
  const buckets = await client.bucketsWithTasks(cabinet.id, cabinet.view.id)
  // The withdrawal cabinet comes with its own ticket; until then no cabinet is one.
  return buckets.map((b) => toDrawer(b, cabinet.view, false))
}

export function useCatalogue(client: VikunjaClient, onSessionEnded: (error: unknown) => boolean): Catalogue {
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
      const projects = await client.listProjects()
      const cabinets: Cabinet[] = projects.filter(isCabinet).map((p) => {
        const { id, default_bucket_id, done_bucket_id } = kanbanView(p)!
        return { id: p.id, name: p.title, view: { id, default_bucket_id, done_bucket_id } }
      })
      const cabinet = cabinets[0] ?? null
      const drawers = cabinet ? await readDrawers(client, cabinet) : []
      if (live.current) setState({ status: 'ready', cabinets, cabinet, drawers, ...atDrawer(drawers[0]) })
    })().catch(fail)
    return () => {
      live.current = false
    }
  }, [client, fail])

  const update = useCallback((change: (s: CatalogueReady) => CatalogueReady) => {
    setState((s) => (s.status === 'ready' ? change(s) : s))
  }, [])

  const openCabinet = useCallback(
    (id: number) => {
      if (state.status !== 'ready') return
      const cabinet = state.cabinets.find((c) => c.id === id)
      if (!cabinet || cabinet.id === state.cabinet?.id) return
      update((s) => ({ ...s, cabinet, drawers: null, drawerId: null, cardId: null }))
      readDrawers(client, cabinet).then(
        (drawers) => live.current && update((s) => (s.cabinet?.id === id ? { ...s, drawers, ...atDrawer(drawers[0]) } : s)),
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

  return { state, openCabinet, openDrawer, next, previous, goTo }
}
