/** The catalogue store, without React: the catalogue's interface, which puts its parts together, and the short actions: browsing, finding, the priority, the checklist and loading an attachment. */
import type { TaskChanges, VikunjaClient } from '../vikunja/client'
import type { AttachmentRef } from '../vikunja/types'
import { createChanges, slip, type SlipTexts } from './changes'
import { trying } from './failures'
import { createFiling } from './filing'
import { checklist, PRIORITY_NAMES, toggleChecklistItem as withItemToggled, type Retyped } from './mapping'
import { createOpening, type WithdrawalCabinetSetting } from './opening'
import { createPencilNotes } from './pencilNotes'
import { afterFinding, atDrawer, onView, shownDrawers, withAllShown, withBuckets, withTask, type CatalogueState } from './state'
import { createTypewriter } from './typewriter'
import type { CardLabel, FindQuery, PencilNote, Place, RelatedCard } from './types'

export { ERROR_MS, slip } from './changes'
export { noWithdrawalCabinet, type WithdrawalCabinetSetting } from './opening'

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
   * brought on view with the whole cabinet around it. Returns the id of the card that comes on view;
   * null, and nothing changes, if there is none.
   */
  find(query: FindQuery): number | null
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

/** The catalogue apart from what draws it. */
export interface CatalogueStore {
  /** Reads everything and shows it; also after closing. */
  open(): void
  /** Stops the slip's timer, and ignores what Vikunja still answers. */
  close(): void
  /** The state as it is now; another object whenever something changed. */
  current(): CatalogueState
  /** Calls `tell` whenever the state changes, until the function it returns is called. */
  subscribe(tell: () => void): () => void
  /** They stay the same functions for the life of the catalogue. */
  actions: Omit<Catalogue, 'state'>
}

/** Downloads a card's attachment, such as an image in its description. */
export type LoadAttachment = (ref: AttachmentRef) => Promise<Blob>

/** Creates the catalogue, closed; what it is created with stays the same for its life. */
export function createCatalogue(
  client: VikunjaClient,
  onSessionEnded: (error: unknown) => boolean,
  withdrawalCabinet: WithdrawalCabinetSetting,
): CatalogueStore {
  const changes = createChanges(onSessionEnded)
  const { current, subscribe, close, ready, update, changeCard, reading } = changes
  const { open, ...opening } = createOpening(client, withdrawalCabinet, changes)

  const find = (query: FindQuery) => {
    const state = ready()
    const after = state && afterFinding(state, query)
    if (!after) return null
    update(() => after)
    return after.cardId
  }

  const showAll = () => update(withAllShown)

  const openDrawer = (id: number) => update((s) => ({ ...s, ...atDrawer(shownDrawers(s)?.find((d) => d.id === id)) }))

  /** Moves by `step` cards, wrapping around at both ends of the drawer. */
  const move = (step: number) =>
    update((s) => {
      const { drawer, position } = onView(s)
      const cards = drawer?.cards ?? []
      return cards.length ? { ...s, cardId: cards[(position + step + cards.length) % cards.length].id } : s
    })

  const next = () => move(1)
  const previous = () => move(-1)
  const goTo = (cardId: number) => update((s) => ({ ...s, cardId }))

  /**
   * Changes some of the card's fields; the card is rebuilt from the task Vikunja returns.
   */
  const saveCard = (fields: TaskChanges, slips: SlipTexts) =>
    changeCard(async (card) => {
      const saved = await trying('change this card', client.patchTask(card.id, fields))
      return { apply: (s) => (s.buckets ? withBuckets(s, withTask(s.buckets, saved)) : s) }
    }, slips)

  const setPriority = (value: number) => {
    void saveCard({ priority: value }, { confirmation: `Priority set to ${PRIORITY_NAMES[value]}.`, failure: 'Priority not changed' })
  }

  const toggleChecklistItem = (index: number, text: string) => {
    const state = ready()
    if (!state || state.saving) return
    const { card } = onView(state)
    if (!card) return
    const item = checklist(card.description).items[index]
    const description = withItemToggled(card.description, index)
    if (!item || item.text !== text || description === card.description) {
      update((s) => ({ ...s, slip: slip('error', 'Checklist not changed: this checklist can’t be ticked here; tick it in Vikunja.') }))
      return
    }
    void saveCard({ description }, { confirmation: `${item.checked ? 'Unticked' : 'Ticked'} “${item.text}”.`, failure: 'Checklist not changed' })
  }

  const loadAttachment = (ref: AttachmentRef) => reading(client.attachment(ref))

  return {
    open,
    close,
    current,
    subscribe,
    actions: {
      tryAgain: open, ...opening, openDrawer, next, previous, goTo, find, showAll, setPriority, toggleChecklistItem, loadAttachment,
      ...createFiling(client, changes), ...createTypewriter(client, changes), ...createPencilNotes(client, changes),
    },
  }
}
