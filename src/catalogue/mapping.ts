/**
 * Catalogue mapping: pure functions that turn Vikunja data into catalogue data.
 * No I/O and no React; every rule from docs/decisions.md that can be stated as
 * input → output lives here.
 */
import type { Bucket, Project, ProjectView } from '../vikunja/types'
import type { Drawer } from './types'

/** The project's kanban view: the one the catalogue shows as drawers. */
export function kanbanView(project: Project): ProjectView | undefined {
  return project.views?.find((v) => v.view_kind === 'kanban')
}

/**
 * A cabinet is every project that isn't archived and has a kanban view. Vikunja's
 * pseudo-projects (such as Favorites) have negative ids and are never cabinets.
 */
export function isCabinet(project: Project): boolean {
  return project.id > 0 && !project.is_archived && kanbanView(project) !== undefined
}

/** A kanban bucket becomes a drawer; its tasks become cards numbered by their per-project index. */
export function toDrawer(bucket: Bucket): Drawer {
  return {
    id: bucket.id,
    name: bucket.title,
    cards: (bucket.tasks ?? []).map((t) => ({ id: t.id, number: t.index, title: t.title })),
  }
}
