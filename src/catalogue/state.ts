/** The catalogue's state and its pure transitions: what is on view, which drawers are shown, and what a reading or finding leads to. */
import type { Bucket, Comment, Task } from '../vikunja/types'
import { finder, startOfFind, toDrawer } from './mapping'
import type { Cabinet, CabinetWithDrawers, Card, Drawer, FindQuery } from './types'

export interface CatalogueReady {
  status: 'ready'
  /** The logged-in user's id, to tell their own pencil notes from others'. */
  userId: number
  cabinets: Cabinet[]
  /** The user's withdrawal cabinet, by project id; null when they have none. */
  withdrawalCabinetId: number | null
  /** Every cabinet's drawers by cabinet id, as last read: where a card can be filed. */
  cabinetDrawers: Record<number, { id: number; name: string }[]>
  cabinet: Cabinet | null
  /** The cabinet's buckets with their tasks as Vikunja last returned them; null while they are being read. */
  buckets: Bucket[] | null
  /** The cabinet's drawers, made from `buckets`; null while they are being read. */
  drawers: Drawer[] | null
  /** The open drawer and the card on view, by id: positions shift when cards are refiled. */
  drawerId: number | null
  cardId: number | null
  /** While only found cards are shown: what they were found by, and which they are. It stays settled until cards are found or read again. */
  found: { query: FindQuery; cardIds: ReadonlySet<number> } | null
  /** A change is on its way to Vikunja; the card stays as it is until Vikunja accepts it. */
  saving: boolean
  /** Everything is being read again, which the user asked for; `saving` is set too, so that the controls wait. */
  readingAgain: boolean
  /** Goes up whenever a pencil note was saved or everything was read again, so that a back in view reads its pencil notes again. */
  pencilNoteSaves: number
  /** How often everything was read: 1 once the catalogue has opened, and one more each time it was read again. */
  timesRead: number
  slip: Slip | null
}

/** The paper slip: a confirmation for 2.8 seconds, or an error when Vikunja refused or couldn't be reached. */
export interface Slip {
  id: number
  kind: 'confirmation' | 'error'
  text: string
}

export type CatalogueState = { status: 'loading' } | { status: 'failed'; error: unknown } | CatalogueReady

/** The open cabinet's drawers with the cards shown: all of them, or only the found ones. */
export function shownDrawers({ drawers, found }: Pick<CatalogueReady, 'drawers' | 'found'>): Drawer[] | null {
  if (!drawers || !found) return drawers
  return drawers.map((d) => ({ ...d, cards: d.cards.filter((c) => found.cardIds.has(c.id)) }))
}

/** The cards in these drawers that match, and what is kept of them while only they are shown; a label has the name it has on them now. */
function findIn(drawers: Drawer[], query: FindQuery): { cards: Card[]; found: NonNullable<CatalogueReady['found']> } {
  const cards = finder(drawers.flatMap((d) => d.cards))(query)
  const label = cards[0]?.labels.find((l) => l.id === query.label?.id) ?? query.label
  return { cards, found: { query: { ...query, label }, cardIds: new Set(cards.map((c) => c.id)) } }
}

/** All cards are shown again, with the same one on view. */
export function withAllShown(s: CatalogueReady): CatalogueReady {
  return { ...s, cardId: onView(s).card?.id ?? s.cardId, found: null }
}

/** What finding cards leads to: the state with only them shown, or, for a single one, with it on view among all cards. Null if there is none. */
export function afterFinding(s: CatalogueReady, query: FindQuery): CatalogueReady | null {
  const drawers = s.drawers ?? []
  const { cards, found } = findIn(drawers, query)
  const { drawer, card } = onView(s)
  const start = startOfFind(drawers, cards, query, { drawerId: drawer?.id ?? null, cardId: card?.id ?? null })
  return start && { ...s, ...start, found: cards.length > 1 ? found : null }
}

/** The open drawer and the card on view, with the card's position among those shown in the drawer. */
export function onView(state: CatalogueReady): { drawer: Drawer | null; card: Card | null; position: number } {
  const drawers = shownDrawers(state)
  const drawer = drawers?.find((d) => d.id === state.drawerId) ?? drawers?.[0] ?? null
  const cards = drawer?.cards ?? []
  const found = cards.findIndex((c) => c.id === state.cardId)
  const position = found >= 0 ? found : 0
  return { drawer, card: cards[position] ?? null, position }
}

/** Opens a drawer at its first card. */
export function atDrawer(drawer: Drawer | undefined) {
  return { drawerId: drawer?.id ?? null, cardId: drawer?.cards[0]?.id ?? null }
}

/** Opens the drawer a card is in, at that card; null if it is in none of them. */
export function atCard(drawers: Drawer[], cardId: number) {
  const drawer = drawers.find((d) => d.cards.some((c) => c.id === cardId))
  return drawer ? { drawerId: drawer.id, cardId } : null
}

/** The state with a freshly read cabinet's buckets, open at a card if one is given, else at the first card of its first drawer. */
export function openedAt(s: CatalogueReady, buckets: Bucket[], cardId?: number): CatalogueReady {
  const ready = withBuckets(s, buckets)
  const drawers = ready.drawers!
  return { ...ready, ...((cardId !== undefined && atCard(drawers, cardId)) || atDrawer(drawers[0])) }
}

/** The state with these buckets and the drawers made from them; they are also where cards can be filed in this cabinet. Without any found card left, all cards are shown again. */
export function withBuckets(s: CatalogueReady, buckets: Bucket[]): CatalogueReady {
  const cabinet = s.cabinet
  if (!cabinet) return { ...s, buckets, drawers: [] }
  const drawers = buckets.map((b) => toDrawer(b, cabinet, s.cabinets, s.withdrawalCabinetId))
  return {
    ...s,
    buckets,
    drawers,
    found: drawers.some((d) => d.cards.some((c) => s.found?.cardIds.has(c.id))) ? s.found : null,
    cabinetDrawers: { ...s.cabinetDrawers, [cabinet.id]: buckets.map((b) => ({ id: b.id, name: b.title })) },
  }
}

/** What is read from Vikunja at the start, and again when the user asks for it. */
export type Read = Pick<CatalogueReady, 'userId' | 'cabinets' | 'withdrawalCabinetId' | 'cabinetDrawers' | 'cabinet'> & { buckets: Bucket[] }

/**
 * The state with everything read again, at the same drawer and card. A card that is no longer in the
 * drawer makes room for the one that now lies in its place, or the last one; a drawer or cabinet that is gone, for the first one.
 * While only found cards are shown, they are found afresh; if none is left, all are shown.
 */
export function withReadAgain(s: CatalogueReady, { buckets, ...read }: Read): CatalogueReady {
  // A cabinet whose drawers couldn't be listed this time keeps the ones known.
  const fresh = { ...s, ...read, cabinetDrawers: { ...s.cabinetDrawers, ...read.cabinetDrawers }, pencilNoteSaves: s.pencilNoteSaves + 1, timesRead: s.timesRead + 1 }
  if (read.cabinet?.id !== s.cabinet?.id) return openedAt(fresh, buckets)
  const all = withBuckets({ ...fresh, found: null }, buckets)
  const again = s.found && findIn(all.drawers!, s.found.query)
  const ready = { ...all, found: again?.cards.length ? again.found : null }
  const { drawer: before, card: was } = onView(s)
  // The card's place among the cards shown from now on: all of them once the filter has ended.
  const cardsBefore = (ready.found ? before : s.drawers?.find((d) => d.id === before?.id))?.cards ?? []
  const position = Math.max(cardsBefore.findIndex((c) => c.id === was?.id), 0)
  const drawers = shownDrawers(ready)!
  const drawer = drawers.find((d) => d.id === before?.id)
  if (!drawer) return { ...ready, ...atDrawer(drawers[0]) }
  const card = drawer.cards.find((c) => c.id === was?.id) ?? drawer.cards[Math.min(position, drawer.cards.length - 1)]
  return { ...ready, drawerId: drawer.id, cardId: card?.id ?? null }
}

/** Every cabinet with its drawers, for the File panel; a cabinet whose drawers could never be read has none. */
export function filingCabinets(state: CatalogueReady): CabinetWithDrawers[] {
  return state.cabinets.map((c) => ({ id: c.id, name: c.name, drawers: state.cabinetDrawers[c.id] ?? [] }))
}

/**
 * The buckets with one task replaced by the task Vikunja returned. A change to a card's fields
 * never changes its comments, so the task keeps the ones read with the drawers, whatever the reply holds.
 * Tasks related to it hold a copy of it, which is brought up to date too.
 */
export function withTask(buckets: Bucket[], saved: Task): Bucket[] {
  const withCopies = (t: Task): Task => ({
    ...t,
    related_tasks: t.related_tasks && Object.fromEntries(Object.entries(t.related_tasks).map(([kind, tasks]) => [kind, tasks.map((r) => (r.id === saved.id ? saved : r))])),
  })
  return buckets.map((b) => ({
    ...b,
    tasks: b.tasks?.map((t) => (t.id === saved.id ? { ...saved, comments: t.comments } : withCopies(t))) ?? null,
  }))
}

/** The buckets with a comment Vikunja returned: in place of the one it had, or after a task's other comments. */
export function withComment(buckets: Bucket[], taskId: number, saved: Comment): Bucket[] {
  const add = (comments: Comment[]) =>
    comments.some((c) => c.id === saved.id) ? comments.map((c) => (c.id === saved.id ? saved : c)) : [...comments, saved]
  return buckets.map((b) => ({ ...b, tasks: b.tasks?.map((t) => (t.id === taskId ? { ...t, comments: add(t.comments ?? []) } : t)) ?? null }))
}
