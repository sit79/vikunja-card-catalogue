/** The catalogue store: app state and actions on top of the Vikunja client and the mapping. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { SessionEndedError, VikunjaError, type TaskChanges, type VikunjaClient } from '../vikunja/client'
import type { AttachmentRef, Bucket, Comment, Label, Task } from '../vikunja/types'
import { CardNotFoundError, cardAfterRefile, ChangedMeanwhileError, checklist, crossOut, editedPencilNote, failureReason, finder, holdsFields, isCabinet, isCrossedOut, isEmptyPencilNote, kanbanView, labelChange, labelNamed, NoSuchLabelError, PRIORITY_NAMES, retypedFields, startOfFind, toCardLabel, toDrawer, toggleChecklistItem as withItemToggled, toPencilNote, trying, uncross, wouldOverwrite, type Retyped, type TypedLabel } from './mapping'
import type { Cabinet, CabinetWithDrawers, Card, CardLabel, Drawer, FindQuery, PencilNote, Place, RelatedCard } from './types'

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

/** What the slip says when Vikunja accepts a change and when it doesn't. */
interface SlipTexts {
  /** Left out when every accepted change brings a slip of its own. */
  confirmation?: string
  failure: string
}

export const CONFIRMATION_MS = 2800
export const ERROR_MS = 6000

export type CatalogueState = { status: 'loading' } | { status: 'failed'; error: unknown } | CatalogueReady

export interface Catalogue {
  state: CatalogueState
  /** Reads the catalogue again after it couldn't be loaded. */
  tryAgain(): void
  /** Reads the cabinets, drawers and cards again, and stays at the card on view; if that fails, everything stays as it was. */
  readAgain(): void
  /** Opens a cabinet at its first drawer; if it can't be read, the card that was on view comes back. */
  openCabinet(id: number): void
  openDrawer(id: number): void
  next(): void
  previous(): void
  goTo(cardId: number): void
  /**
   * Brings a related card on view, in whichever drawer or cabinet it is. If it can't be found or opened,
   * the card that was on view comes back.
   */
  lookUp(related: RelatedCard): void
  /**
   * Finds cards in the open cabinet, among those already read, and shows only them; a single one is
   * brought on view with the whole cabinet around it. Does nothing if there is none.
   */
  find(query: FindQuery): void
  /** Shows all cards again after finding some; the card on view stays. */
  showAll(): void
  /**
   * Refiles the card on view to a drawer of any cabinet (out of the withdrawal cabinet, that is
   * restoring it); the next card in the drawer comes forward.
   */
  refile(target: Place): void
  /** Withdraws the card on view to the withdrawal cabinet's default drawer. */
  withdraw(): void
  /** Sets the priority of the card on view (0 Unset … 5 DO NOW). */
  setPriority(value: number): void
  /**
   * Ticks or unticks a checklist item of the card on view, by its position among the card's items.
   * `text` is the item's text as shown, so a click never ticks a different item than the one it named.
   */
  toggleChecklistItem(index: number, text: string): void
  /**
   * Retypes the card on view, sending only what changed; an empty title is refused. A label is taken
   * off or put on with calls of its own. Resolves to whether the card now says what was typed.
   */
  retype(typed: Retyped): Promise<boolean>
  /**
   * Creates a card in the cabinet on view, files it into the default drawer and shows it there; an empty
   * title is refused. Resolves to whether the card now exists, even if not everything else worked out:
   * then it must not be typed a second time.
   */
  typeNewCard(typed: Retyped): Promise<boolean>
  /** Reads the labels a card can be given. */
  loadLabels(): Promise<CardLabel[]>
  loadAttachment: LoadAttachment
  /** Reads all pencil notes of a card. */
  loadPencilNotes(cardId: number): Promise<PencilNote[]>
  /** Adds a pencil note (as HTML) to the card on view. Resolves to whether Vikunja took it. */
  addPencilNote(html: string): Promise<boolean>
  /** Crosses out one of the user's own pencil notes on the card on view, or uncrosses it. */
  toggleCrossedOut(note: PencilNote): void
  /**
   * Saves what was typed (as HTML; null: nothing) into one of the user's own pencil notes on the card
   * on view. Resolves to whether the pencil note now says so.
   */
  editPencilNote(note: PencilNote, typed: string | null): Promise<boolean>
}

/** Downloads a card's attachment, such as an image in its description. */
export type LoadAttachment = (ref: AttachmentRef) => Promise<Blob>

/**
 * Which project is a user's withdrawal cabinet. For now it comes from deploy-time configuration
 * (username → project id); a later version reads it from the user's Vikunja settings instead.
 */
export type WithdrawalCabinetSetting = (username: string) => number | null | Promise<number | null>

export const noWithdrawalCabinet: WithdrawalCabinetSetting = () => null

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
function withAllShown(s: CatalogueReady): CatalogueReady {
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
function atDrawer(drawer: Drawer | undefined) {
  return { drawerId: drawer?.id ?? null, cardId: drawer?.cards[0]?.id ?? null }
}

/** Opens the drawer a card is in, at that card; null if it is in none of them. */
function atCard(drawers: Drawer[], cardId: number) {
  const drawer = drawers.find((d) => d.cards.some((c) => c.id === cardId))
  return drawer ? { drawerId: drawer.id, cardId } : null
}

/** The state with a freshly read cabinet's buckets, open at a card if one is given, else at the first card of its first drawer. */
function openedAt(s: CatalogueReady, buckets: Bucket[], cardId?: number): CatalogueReady {
  const ready = withBuckets(s, buckets)
  const drawers = ready.drawers!
  return { ...ready, ...((cardId !== undefined && atCard(drawers, cardId)) || atDrawer(drawers[0])) }
}

/** The state with these buckets and the drawers made from them; they are also where cards can be filed in this cabinet. Without any found card left, all cards are shown again. */
function withBuckets(s: CatalogueReady, buckets: Bucket[]): CatalogueReady {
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
type Read = Pick<CatalogueReady, 'userId' | 'cabinets' | 'withdrawalCabinetId' | 'cabinetDrawers' | 'cabinet'> & { buckets: Bucket[] }

/**
 * The state with everything read again, at the same drawer and card. A card that is no longer in the
 * drawer makes room for the one that now lies in its place, or the last one; a drawer or cabinet that is gone, for the first one.
 * While only found cards are shown, they are found afresh; if none is left, all are shown.
 */
function withReadAgain(s: CatalogueReady, { buckets, ...read }: Read): CatalogueReady {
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

/** How a filing is worded: into the withdrawal cabinet, out of it, or anywhere else. */
const FILING = {
  withdraw: { verb: 'Withdrawn', failure: 'Card not withdrawn' },
  restore: { verb: 'Restored', failure: 'Card not restored' },
  refile: { verb: 'Refiled', failure: 'Card not refiled' },
} as const

/**
 * The buckets with one task replaced by the task Vikunja returned. A change to a card's fields
 * never changes its comments, so the task keeps the ones read with the drawers, whatever the reply holds.
 * Tasks related to it hold a copy of it, which is brought up to date too.
 */
function withTask(buckets: Bucket[], saved: Task): Bucket[] {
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
function withComment(buckets: Bucket[], taskId: number, saved: Comment): Bucket[] {
  const add = (comments: Comment[]) =>
    comments.some((c) => c.id === saved.id) ? comments.map((c) => (c.id === saved.id ? saved : c)) : [...comments, saved]
  return buckets.map((b) => ({ ...b, tasks: b.tasks?.map((t) => (t.id === taskId ? { ...t, comments: add(t.comments ?? []) } : t)) ?? null }))
}

/** Whether a task's labels are still the ones on the card. */
function hasLabels(task: Task, card: Card): boolean {
  const ids = (labels: { id: number }[]) => labels.map((l) => l.id).sort((a, b) => a - b).join()
  return ids(task.labels ?? []) === ids(card.labels)
}

/**
 * What Vikunja accepted: how to show it, and a slip other than the usual confirmation if need be;
 * an error slip when Vikunja accepted only part of the change.
 */
interface Accepted {
  apply(s: CatalogueReady): CatalogueReady
  slip?: Slip
}

let slipCount = 0
export const slip = (kind: Slip['kind'], text: string): Slip => ({ id: ++slipCount, kind, text })

export function useCatalogue(
  client: VikunjaClient,
  onSessionEnded: (error: unknown) => boolean,
  withdrawalCabinet: WithdrawalCabinetSetting,
): Catalogue {
  const [state, setState] = useState<CatalogueState>({ status: 'loading' })
  const live = useRef(true)
  // Goes up when the user asks to load the catalogue again.
  const [attempt, setAttempt] = useState(0)

  const fail = useCallback(
    (error: unknown) => {
      if (live.current && !onSessionEnded(error)) setState({ status: 'failed', error })
    },
    [onSessionEnded],
  )

  /** Reads everything, with the cards of the cabinet with this id, or of the first one if there is none. */
  const readEverything = useCallback(
    async (cabinetId?: number): Promise<Read> => {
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
        Promise.all(
          cabinets.map((c) =>
            client.buckets(c.id, c.view.id).catch((error: unknown) => {
              if (error instanceof SessionEndedError) throw error
              return null
            }),
          ),
        ),
      ])
      const cabinetDrawers = Object.fromEntries(cabinets.flatMap((c, i) => {
        const buckets = drawerLists[i]
        return buckets ? [[c.id, buckets.map((b) => ({ id: b.id, name: b.title }))]] : []
      }))
      return { userId: user.id, cabinets, withdrawalCabinetId, cabinetDrawers, cabinet, buckets }
    },
    [client, withdrawalCabinet],
  )

  useEffect(() => {
    live.current = true
    readEverything().then(({ buckets, ...read }) => {
      if (!live.current) return
      const empty: CatalogueReady = {
        status: 'ready', ...read, buckets: null, drawers: null, drawerId: null, cardId: null, found: null, saving: false, readingAgain: false, pencilNoteSaves: 0, timesRead: 1, slip: null,
      }
      setState(openedAt(empty, buckets))
    }).catch(fail)
    return () => {
      live.current = false
    }
  }, [attempt, fail, readEverything])

  const tryAgain = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  const update = useCallback((change: (s: CatalogueReady) => CatalogueReady) => {
    setState((s) => (s.status === 'ready' ? change(s) : s))
  }, [])

  // The last place whose drawers were read: where the user returns to if another cabinet can't be opened.
  const lastPlace = useRef<Pick<CatalogueReady, 'cabinet' | 'buckets' | 'drawers' | 'drawerId' | 'cardId' | 'found'> | null>(null)
  // Counts the cabinets opened, so that only the answer for the last one picked counts.
  const openings = useRef(0)

  /**
   * Leaves the cabinet on view for one that has to be read first, and opens it at a card if one is given. If it
   * can't be read, the place the user left comes back, with an error slip.
   */
  const leaveFor = useCallback(
    (cabinet: Cabinet, read: () => Promise<{ cabinet: Cabinet; buckets: Bucket[] }>, failure: (error: unknown) => string, atCardId?: number) => {
      if (state.status !== 'ready') return
      if (state.drawers) {
        const { buckets, drawers, drawerId, cardId, found } = state
        lastPlace.current = { cabinet: state.cabinet, buckets, drawers, drawerId, cardId, found }
      }
      const opening = ++openings.current
      update((s) => ({ ...s, cabinet, buckets: null, drawers: null, drawerId: null, cardId: null, found: null }))
      read().then(
        ({ cabinet, buckets }) => {
          if (live.current && openings.current === opening) update((s) => openedAt({ ...s, cabinet }, buckets, atCardId))
        },
        (error: unknown) => {
          if (!live.current || onSessionEnded(error) || openings.current !== opening) return
          update((s) => ({ ...s, ...lastPlace.current, slip: slip('error', failure(error)) }))
        },
      )
    },
    [onSessionEnded, state, update],
  )

  const readAgain = useCallback(() => {
    // While a cabinet is being opened, its drawers are being read anyway.
    if (state.status !== 'ready' || state.saving || !state.drawers) return
    update((s) => ({ ...s, saving: true, readingAgain: true }))
    const done = { saving: false, readingAgain: false }
    trying('open this cabinet', readEverything(state.cabinet?.id)).then(
      (read) => {
        if (live.current) update((s) => ({ ...withReadAgain(s, read), ...done }))
      },
      (error: unknown) => {
        if (!live.current || onSessionEnded(error)) return
        update((s) => ({ ...s, ...done, slip: slip('error', `Drawers not read again: ${failureReason(error)}.`) }))
      },
    )
  }, [onSessionEnded, readEverything, state, update])

  const openCabinet = useCallback(
    (id: number) => {
      if (state.status !== 'ready') return
      const cabinet = state.cabinets.find((c) => c.id === id)
      if (!cabinet || cabinet.id === state.cabinet?.id) return
      leaveFor(
        cabinet,
        async () => ({ cabinet, buckets: await trying('open this cabinet', client.bucketsWithTasks(cabinet.id, cabinet.view.id)) }),
        (error) => `Cabinet “${cabinet.name}” not opened: ${failureReason(error)}.`,
      )
    },
    [client, leaveFor, state],
  )

  const lookUp = useCallback(
    (related: RelatedCard) => {
      if (state.status !== 'ready' || state.saving || !state.cabinet || !state.drawers) return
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
    },
    [client, leaveFor, state, update],
  )

  const find = useCallback((query: FindQuery) => update((s) => afterFinding(s, query) ?? s), [update])

  const showAll = useCallback(() => update(withAllShown), [update])

  const openDrawer = useCallback(
    (id: number) => update((s) => ({ ...s, ...atDrawer(shownDrawers(s)?.find((d) => d.id === id)) })),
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
   * Sends a change to Vikunja. Nothing on screen changes until Vikunja has
   * accepted it; then `send`'s result applies Vikunja's answer and a confirmation slip shows. If
   * Vikunja refuses or can't be reached, an error slip says why and the card stays as it is.
   * Resolves to whether Vikunja accepted all of it, and never rejects.
   */
  const change = useCallback(
    (send: () => Promise<Accepted>, slips: SlipTexts): Promise<boolean> => {
      if (state.status !== 'ready' || state.saving) return Promise.resolve(false)
      update((s) => ({ ...s, saving: true }))
      return send().then(
        (accepted) => {
          if (live.current) update((s) => ({ ...accepted.apply(s), saving: false, slip: accepted.slip ?? slip('confirmation', slips.confirmation ?? 'Saved.') }))
          return accepted.slip?.kind !== 'error'
        },
        (error: unknown) => {
          if (!live.current || onSessionEnded(error)) return false
          update((s) => ({ ...s, saving: false, slip: slip('error', `${slips.failure}: ${failureReason(error)}.`) }))
          return false
        },
      )
    },
    [onSessionEnded, state, update],
  )

  /** Sends a change of the card on view, as `change` does. */
  const changeCard = useCallback(
    (send: (card: Card) => Promise<Accepted>, slips: SlipTexts): Promise<boolean> => {
      const card = state.status === 'ready' ? onView(state).card : null
      return card ? change(() => send(card), slips) : Promise.resolve(false)
    },
    [change, state],
  )

  /**
   * Changes some of the card's fields; the card is rebuilt from the task Vikunja returns.
   */
  const saveCard = useCallback(
    (changes: TaskChanges, slips: SlipTexts) =>
      changeCard(async (card) => {
        const saved = await trying('change this card', client.patchTask(card.id, changes))
        return { apply: (s) => (s.buckets ? withBuckets(s, withTask(s.buckets, saved)) : s) }
      }, slips),
    [changeCard, client],
  )

  /**
   * Files the card on view into a drawer of a cabinet (`drawer` null: the cabinet's default drawer).
   * Within the cabinet that is a bucket move. Into another cabinet the card changes project, which
   * puts it in that cabinet's default drawer (a done card: its done drawer) with a new number, and
   * then moves to the drawer if it is another one. Then the drawers are read again so that counts, order, numbers and done are Vikunja's.
   */
  const fileCard = useCallback(
    (to: Cabinet, drawer: { id: number; name: string } | null) => {
      if (state.status !== 'ready' || !state.cabinet) return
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
          let notInto = ''
          if (to.id === cabinet.id) {
            await trying('change this card', client.moveToBucket(cabinet.id, cabinet.view.id, target.id, card.id))
          } else {
            await trying('change this card', client.patchTask(card.id, { project_id: to.id }))
            if (target.id !== landing.id) {
              try {
                await trying('change this card', client.moveToBucket(to.id, to.view.id, target.id, card.id))
              } catch (error) {
                if (onSessionEnded(error)) throw error
                notInto = `, but not into ${target.name}: ${failureReason(error)}`
              }
            }
          }
          const outcome = `${verb} to ${placeName(notInto ? landing : target)}${notInto}`
          // The next one shown, or, after the last found card in the drawer, the one that lies behind it once all are shown again.
          const next = cardAfterRefile(from.cards, card.id) ?? cardAfterRefile(state.drawers?.find((d) => d.id === from.id)?.cards ?? [], card.id)
          // Read the drawers again so that counts, order and done are Vikunja's.
          let buckets: Bucket[]
          try {
            buckets = await trying('open this cabinet', client.bucketsWithTasks(cabinet.id, cabinet.view.id))
          } catch (error) {
            if (onSessionEnded(error)) throw error
            return { apply: (s) => s, slip: slip('error', `${outcome}${notInto ? '; ' : ', but '}the drawers couldn’t be read again: ${failureReason(error)}.`) }
          }
          return {
            apply: (s) => {
              if (s.cabinet?.id !== cabinet.id) return s
              // Bring the next card forward only if the refiled card is still on view; if the user moved
              // on meanwhile (another card or drawer), they stay where they went.
              const stillOnIt = s.drawerId === from.id && s.cardId === card.id
              return { ...withBuckets(s, buckets), cardId: stillOnIt ? next : s.cardId }
            },
            slip: notInto ? slip('error', `${outcome}.`) : undefined,
          }
        },
        { confirmation: `${verb} to ${placeName(target)}.`, failure },
      )
    },
    [changeCard, client, onSessionEnded, state],
  )

  const refile = useCallback(
    ({ cabinetId, drawerId }: Place) => {
      if (state.status !== 'ready') return
      const to = state.cabinets.find((c) => c.id === cabinetId)
      const drawer = state.cabinetDrawers[cabinetId]?.find((d) => d.id === drawerId)
      if (to && drawer) fileCard(to, drawer)
    },
    [fileCard, state],
  )

  const withdraw = useCallback(() => {
    if (state.status !== 'ready') return
    const to = state.cabinets.find((c) => c.id === state.withdrawalCabinetId)
    if (to) fileCard(to, null)
  }, [fileCard, state])

  const setPriority = useCallback(
    (value: number) => {
      void saveCard({ priority: value }, { confirmation: `Priority set to ${PRIORITY_NAMES[value]}.`, failure: 'Priority not changed' })
    },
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
      void saveCard({ description }, { confirmation: `${item.checked ? 'Unticked' : 'Ticked'} “${item.text}”.`, failure: 'Checklist not changed' })
    },
    [saveCard, state, update],
  )

  /** The label to put on a card, as Vikunja has it now; created only if the user asked for a new one and there is none with that name yet. */
  const labelToPutOn = useCallback(
    async (typed: TypedLabel): Promise<{ label: Label; created: boolean }> => {
      const labels = await trying('read the labels', client.labels())
      const found = typed.id === null ? labelNamed(labels, typed.name, (l) => l.title) : labels.find((l) => l.id === typed.id)
      if (found) return { label: found, created: false }
      if (typed.id === null && typed.isNew) return { label: await trying('add a label', client.createLabel(typed.name)), created: true }
      throw new NoSuchLabelError(typed.name)
    },
    [client],
  )

  const retype = useCallback(
    async (typed: Retyped) => {
      if (state.status !== 'ready' || state.saving) return false
      const onViewCard = onView(state).card
      if (!onViewCard) return false
      if (!typed.title.trim()) {
        update((s) => ({ ...s, slip: slip('error', 'Card not retyped: the title is empty.') }))
        return false
      }
      const changes = retypedFields(typed)
      const fieldsChanged = Object.keys(changes).length > 0
      const label = labelChange(onViewCard.labels, typed.label)
      if (!fieldsChanged && !label) return true
      return changeCard(
        async (card) => {
          // The view may have been opened long ago: a change made elsewhere since then isn't overwritten.
          // The title and description are compared with what the view opened with, because the card on view is
          // read again when only some of the calls worked. Labels are compared with that card: they show what is left.
          const now = await trying('open this card', client.task(card.id))
          const overwrites =
            wouldOverwrite(changes.title, typed.opened.title, now.title) ||
            wouldOverwrite(changes.description, typed.opened.description, now.description ?? '') ||
            (label !== null && !hasLabels(now, card))
          if (overwrites) throw new ChangedMeanwhileError('card')

          // Up to three calls. The label goes first, so that the title and description stay unsaved, and
          // typed, until everything else is done. `task` is the card as Vikunja has it after each call.
          let task = now
          const putOn = label?.putOn ? await labelToPutOn(label.putOn) : null
          const steps: { done: string; missing: string; send(): Promise<Task> }[] = []
          if (label?.takeOff) {
            const { id, name } = label.takeOff
            steps.push({ done: `“${name}” taken off`, missing: `“${name}” not taken off`, send: async () => {
              await trying('change this card', client.removeLabelFromTask(card.id, id))
              return { ...task, labels: [] }
            } })
          }
          if (putOn) {
            const { id, title } = putOn.label
            steps.push({ done: `“${title}” put on`, missing: `“${title}” not put on`, send: async () => {
              await trying('change this card', client.addLabelToTask(card.id, id))
              return { ...task, labels: [putOn.label] }
            } })
          }
          if (fieldsChanged) {
            const fields = Object.keys(changes).join(' and ')
            steps.push({ done: `${fields} retyped`, missing: `${fields} not retyped`, send: () => trying('change this card', client.patchTask(card.id, changes)) })
          }
          const done = putOn?.created ? [`New label “${putOn.label.title}” created`] : []
          let partialSlip: Slip | undefined
          let onlyFieldsMissing = false
          for (const [i, step] of steps.entries()) {
            try {
              task = await step.send()
              done.push(step.done)
            } catch (error) {
              if (done.length === 0 || onSessionEnded(error)) throw error
              const missing = steps.slice(i).map((s) => s.missing)
              onlyFieldsMissing = fieldsChanged && missing.length === 1
              partialSlip = slip('error', `${done.join(', ')}, but ${missing.join(', ')}: ${failureReason(error)}.`)
              break
            }
          }
          // Label calls don't return the card: read it again for its dates. If that fails, the label is saved all the same.
          if (partialSlip || !fieldsChanged) {
            task = await client.task(card.id).catch((error: unknown) => {
              if (onSessionEnded(error)) throw error
              return task
            })
          }
          // Vikunja took the title and description after all; only its reply was lost.
          if (onlyFieldsMissing && holdsFields(task, changes)) partialSlip = undefined
          return { apply: (s) => (s.buckets ? withBuckets(s, withTask(s.buckets, task)) : s), slip: partialSlip }
        },
        { confirmation: 'Retyped.', failure: 'Card not retyped' },
      )
    },
    [changeCard, client, labelToPutOn, onSessionEnded, state, update],
  )

  const typeNewCard = useCallback(
    async (typed: Retyped) => {
      if (state.status !== 'ready' || !state.cabinet) return false
      const cabinet = state.cabinet
      if (!typed.title.trim()) {
        update((s) => ({ ...s, slip: slip('error', 'Card not typed: the title is empty.') }))
        return false
      }
      let exists = false
      await change(
        async () => {
          // The label first: if it can't be had, nothing is saved yet and the card can stay in the typewriter.
          const label = labelChange([], typed.label)?.putOn
          const putOn = label ? await labelToPutOn(label) : null
          let task: Task
          try {
            task = await trying('change this cabinet', client.createTask(cabinet.id, { title: typed.title.trim(), ...(typed.description ? { description: typed.description } : {}) }))
          } catch (error) {
            if (!putOn?.created || onSessionEnded(error)) throw error
            return { apply: (s) => s, slip: slip('error', `New label “${putOn.label.title}” created, but card not typed: ${failureReason(error)}.`) }
          }
          exists = true

          // From here on the card is in Vikunja: whatever fails is named in the slip, and the rest still goes ahead.
          const problems: string[] = []
          const attempt = async <T,>(missing: string, send: () => Promise<T>): Promise<T | null> => {
            try {
              return await send()
            } catch (error) {
              if (onSessionEnded(error)) throw error
              problems.push(`${missing}: ${failureReason(error)}`)
              return null
            }
          }
          const readDrawers = () => attempt('the drawers couldn’t be read again', () => trying('open this cabinet', client.bucketsWithTasks(cabinet.id, cabinet.view.id)))
          const holdsCard = (b: Bucket) => b.tasks?.some((t) => t.id === task.id) ?? false

          // Vikunja's reply doesn't say which drawer the card is in, so the drawers do.
          const first = await readDrawers()
          let buckets = first
          const target = first?.find((b) => b.id === cabinet.view.default_bucket_id)
          const elsewhere = target && !holdsCard(target)
          let refiled = false
          if (elsewhere) await attempt(`not refiled to ${target.title}`, async () => {
            await trying('change this card', client.moveToBucket(cabinet.id, cabinet.view.id, target.id, task.id))
            refiled = true
          })
          if (putOn) await attempt(`“${putOn.label.title}” not put on`, () => trying('change this card', client.addLabelToTask(task.id, putOn.label.id)))
          // If they can't be read a second time, the first reading still shows the card, unless it was refiled since.
          if (first && (elsewhere || putOn)) buckets = (await readDrawers()) ?? (refiled ? null : first)

          const drawer = buckets?.find(holdsCard)
          const outcome = `Card #${task.index} typed${drawer ? ` and filed in ${drawer.title}` : ''}`
          return {
            apply: (s) => {
              if (s.cabinet?.id !== cabinet.id) return s
              return buckets && drawer ? { ...withBuckets(s, buckets), drawerId: drawer.id, cardId: task.id, found: null } : withAllShown(s)
            },
            slip: problems.length ? slip('error', `${outcome}, but ${problems.join('; ')}.`) : slip('confirmation', `${outcome}.`),
          }
        },
        { failure: 'Card not typed' },
      )
      return exists
    },
    [change, client, labelToPutOn, onSessionEnded, state, update],
  )

  /** A read for the screen to show: if it fails because the session ended, the user is sent to log in. */
  const reading = useCallback(
    <T,>(read: Promise<T>) =>
      read.catch((error: unknown) => {
        onSessionEnded(error)
        throw error
      }),
    [onSessionEnded],
  )

  const loadAttachment = useCallback((ref: AttachmentRef) => reading(client.attachment(ref)), [client, reading])

  const loadLabels = useCallback(async () => (await reading(client.labels())).map(toCardLabel), [client, reading])

  const userId = state.status === 'ready' ? state.userId : 0
  const loadPencilNotes = useCallback(
    async (cardId: number) => (await reading(trying('open this card', client.comments(cardId)))).map((c) => toPencilNote(c, userId)),
    [client, reading, userId],
  )

  /** Writes a pencil note of the card on view, then reads the card again: Vikunja moves its last change. */
  const savePencilNote = useCallback(
    (send: (card: Card) => Promise<Comment>, slips: SlipTexts) =>
      changeCard(async (card) => {
        const comment = await send(card)
        const task = await client.task(card.id).catch((error: unknown) => {
          // The pencil note is saved all the same; the card's dates catch up when the drawers are next read.
          if (onSessionEnded(error)) throw error
          return null
        })
        return {
          apply: (s) => ({
            ...(s.buckets ? withBuckets(s, withComment(task ? withTask(s.buckets, task) : s.buckets, card.id, comment)) : s),
            pencilNoteSaves: s.pencilNoteSaves + 1,
          }),
        }
      }, slips),
    [changeCard, client, onSessionEnded],
  )

  const cardNumber = state.status === 'ready' ? onView(state).card?.number : undefined
  const addPencilNote = useCallback(
    (html: string) =>
      savePencilNote((card) => trying('change this card', client.addComment(card.id, html)), {
        confirmation: `Pencil note added to card #${cardNumber}.`,
        failure: 'Pencil note not added',
      }),
    [cardNumber, client, savePencilNote],
  )

  const toggleCrossedOut = useCallback(
    (note: PencilNote) => {
      const crossed = isCrossedOut(note.html)
      void savePencilNote(async (card) => {
        // As Vikunja has it now: it may have been edited since the back was turned.
        const { comment } = await trying('open this pencil note', client.comment(card.id, note.id))
        return trying('change this pencil note', client.updateComment(card.id, note.id, crossed ? uncross(comment) : crossOut(comment)))
      }, {
        confirmation: crossed ? 'Pencil note uncrossed.' : 'Pencil note crossed out.',
        failure: crossed ? 'Pencil note not uncrossed' : 'Pencil note not crossed out',
      })
    },
    [client, savePencilNote],
  )

  const editPencilNote = useCallback(
    async (note: PencilNote, typed: string | null) => {
      if (typed === null) return true
      if (isEmptyPencilNote(typed)) {
        update((s) => ({ ...s, slip: slip('error', 'Pencil note not edited: it is empty; cross it out to take it back.') }))
        return false
      }
      return savePencilNote(async (card) => {
        // A change made elsewhere since the back was turned isn't overwritten.
        const { comment } = await trying('open this pencil note', client.comment(card.id, note.id))
        if (comment !== note.html) throw new ChangedMeanwhileError('pencil note')
        return trying('change this pencil note', client.updateComment(card.id, note.id, editedPencilNote(comment, typed)))
      }, {
        confirmation: 'Pencil note edited.',
        failure: 'Pencil note not edited',
      })
    },
    [client, savePencilNote, update],
  )

  return { state, tryAgain, readAgain, openCabinet, openDrawer, next, previous, goTo, lookUp, find, showAll, refile, withdraw, setPriority, toggleChecklistItem, retype, typeNewCard, loadLabels, loadAttachment, loadPencilNotes, addPencilNote, toggleCrossedOut, editPencilNote }
}
