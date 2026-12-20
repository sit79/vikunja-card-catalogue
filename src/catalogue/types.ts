import type { ProjectView } from '../vikunja/types'

/** The catalogue's own words for what Vikunja holds (see GLOSSARY.md). */

export interface Cabinet {
  /** The Vikunja project id. */
  id: number
  name: string
  /** The project's kanban view, whose buckets are the drawers. */
  view: Pick<ProjectView, 'id' | 'default_bucket_id' | 'done_bucket_id'>
}

export interface Card {
  /** Vikunja's global task id: how the app identifies a card. */
  id: number
  /** The card number, Vikunja's per-project `index`. Display only. */
  number: number
  title: string
  /** e.g. `AFU 12 S58` */
  callNumber: string
  stamp: { word: string; date: string }
}

export interface Drawer {
  id: number
  name: string
  cards: Card[]
}
