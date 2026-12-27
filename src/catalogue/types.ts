import type { ProjectView } from '../vikunja/types'

/** The catalogue's own words for what Vikunja holds (see GLOSSARY.md). */

export interface Cabinet {
  /** The Vikunja project id. */
  id: number
  name: string
  /** The project's kanban view, whose buckets are the drawers. */
  view: Pick<ProjectView, 'id' | 'default_bucket_id' | 'done_bucket_id'>
}

/** A drawer of a cabinet: where a card is, or where it can be filed. */
export interface Place {
  cabinetId: number
  drawerId: number
}

/** A cabinet with its drawers' names: what the File panel offers. */
export interface CabinetWithDrawers {
  id: number
  name: string
  drawers: { id: number; name: string }[]
}

/** One of the back's date stamps, e.g. Received 14 MAR 2026. */
export interface DateStamp {
  label: string
  date: string
}

/** A pencil note: a Vikunja comment, handwritten on the back with its author and date. */
export interface PencilNote {
  id: number
  /** The comment's HTML, as stored. */
  html: string
  created: string
  /** Who wrote it: their display name, or their username. */
  author: string
  /** The user wrote it: they can edit it and cross it out; pencil notes by others they can reply to. */
  own: boolean
}

/** A label a card has or can be given. */
export interface CardLabel {
  /** Vikunja's label id. */
  id: number
  name: string
}

/** A related card as the see-also names it. */
export interface RelatedCard {
  /** Vikunja's global task id. */
  id: number
  /** The cabinet it was in when the drawers were read. */
  cabinetId: number
  /** As stored, with the emoji at its start. */
  title: string
  /** As the card shows it: `#14`, `Garden #5`, or `#3†` for a withdrawn card. */
  printed: string
  /** In words, for a slip or a screen reader: the same, but `Dropped #3` for a withdrawn card. */
  name: string
}

export interface Card {
  /** Vikunja's global task id: how the app identifies a card. */
  id: number
  /** The card number, Vikunja's per-project `index`. Display only. */
  number: number
  /** As stored; shown without the emoji at its start (`titleParts`). */
  title: string
  /** e.g. `AFU 12 S58` */
  callNumber: string
  stamp: { word: string; date: string }
  /** The back's date stamps: received, last changed, completed for a done card. */
  dateStamps: DateStamp[]
  /** e.g. `Board › Open, 2026. Checklist 1/3.` */
  imprint: string
  /** Vikunja's description HTML, as stored (sanitised only when shown). */
  description: string
  /** The related cards the front names, in that order. */
  seeAlso: RelatedCard[]
  /** The card's labels, in Vikunja's order; the first gives the call number. */
  labels: CardLabel[]
  /** It has at least one, crossed out or not: the pencil asterisk shows. */
  hasPencilNotes: boolean
  priority: Priority
  /** In the withdrawal cabinet. */
  withdrawn: boolean
}

export interface Priority {
  /** Vikunja's priority, 0–5. */
  value: number
  name: 'Unset' | 'Low' | 'Medium' | 'High' | 'Urgent' | 'DO NOW'
  /** Signal clip colour, or null for no clip. */
  clip: string | null
  doNow: boolean
}

export interface Drawer {
  id: number
  name: string
  cards: Card[]
}

/** What the user fills in to find cards; everything filled in has to match. */
export interface FindQuery {
  /** A card number or words, as typed. */
  text: string
  label: CardLabel | null
  /** The lowest Vikunja priority a card may have; 0 for any. */
  lowestPriority: number
}
