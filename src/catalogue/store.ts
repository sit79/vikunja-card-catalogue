/** The catalogue store: app state and actions on top of the Vikunja client and the mapping. */
import { useEffect, useState } from 'react'
import type { VikunjaClient } from '../vikunja/client'
import { isCabinet, kanbanView, toDrawer } from './mapping'
import type { Cabinet, Drawer } from './types'

export type CatalogueState =
  | { status: 'loading' }
  | { status: 'failed'; error: unknown }
  | { status: 'ready'; cabinets: Cabinet[]; cabinet: Cabinet | null; drawers: Drawer[] }

async function loadCatalogue(client: VikunjaClient): Promise<CatalogueState> {
  const projects = await client.listProjects()
  const cabinets: Cabinet[] = projects.filter(isCabinet).map((p) => ({ id: p.id, name: p.title, viewId: kanbanView(p)!.id }))
  const cabinet = cabinets[0] ?? null
  if (!cabinet) return { status: 'ready', cabinets, cabinet, drawers: [] }
  const buckets = await client.bucketsWithTasks(cabinet.id, cabinet.viewId)
  return { status: 'ready', cabinets, cabinet, drawers: buckets.map(toDrawer) }
}

export function useCatalogue(client: VikunjaClient, onSessionEnded: (error: unknown) => boolean): CatalogueState {
  const [state, setState] = useState<CatalogueState>({ status: 'loading' })
  useEffect(() => {
    let live = true
    loadCatalogue(client).then(
      (s) => live && setState(s),
      (error) => live && !onSessionEnded(error) && setState({ status: 'failed', error }),
    )
    return () => {
      live = false
    }
  }, [client, onSessionEnded])
  return state
}
