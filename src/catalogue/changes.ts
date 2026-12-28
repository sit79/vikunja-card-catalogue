/** The catalogue's changes: its current state and who is told about it, whether it is open and so whether an answer still counts, sending a change to Vikunja, and the slips with their timers. */
import { failureReason } from './failures'
import { onView, type CatalogueReady, type CatalogueState, type Slip } from './state'
import type { Card } from './types'

/** What the slip says when Vikunja accepts a change and when it doesn't. */
export interface SlipTexts {
  /** Left out when every accepted change brings a slip of its own. */
  confirmation?: string
  failure: string
}

export const CONFIRMATION_MS = 2800
export const ERROR_MS = 6000

/**
 * What Vikunja accepted: how to show it, and a slip other than the usual confirmation if need be;
 * an error slip when Vikunja accepted only part of the change.
 */
export interface Accepted {
  apply(s: CatalogueReady): CatalogueReady
  slip?: Slip
}

let slipCount = 0
export const slip = (kind: Slip['kind'], text: string): Slip => ({ id: ++slipCount, kind, text })
/** The error slip for a change that is only half done; none if nothing is missing from it. */
export const halfDoneSlip = (text: string | null) => (text === null ? undefined : slip('error', text))

export type Changes = ReturnType<typeof createChanges>

/** Creates the state of a closed catalogue, with what the catalogue's other parts read and change it by. */
export function createChanges(onSessionEnded: (error: unknown) => boolean) {
  let current: CatalogueState = { status: 'loading' }
  const subscribers = new Set<() => void>()
  let slipTimer: ReturnType<typeof setTimeout> | undefined
  // A new one each time the catalogue is opened, null while it is closed: an answer counts only for the opening it was asked in.
  let opening: object | null = null

  const ready = () => (current.status === 'ready' ? current : null)

  const set = (state: CatalogueState) => {
    const slipBefore = ready()?.slip
    current = state
    const slipNow = ready()?.slip
    // A slip goes away by itself: a confirmation after 2.8 seconds, an error a little later.
    if (slipNow !== slipBefore) {
      clearTimeout(slipTimer)
      if (slipNow) slipTimer = setTimeout(() => update((s) => ({ ...s, slip: null })), slipNow.kind === 'confirmation' ? CONFIRMATION_MS : ERROR_MS)
    }
    subscribers.forEach((tell) => tell())
  }

  const update = (change: (s: CatalogueReady) => CatalogueReady) => {
    const state = ready()
    if (state) set(change(state))
  }

  /**
   * Hands on Vikunja's answer, or why there is none. The one place for what every action has to heed: an answer
   * that comes after the catalogue was closed is ignored, and if the session has ended, the user is sent to log in.
   */
  const whenAnswered = <T,>(answer: Promise<T>, answered: (answer: T) => void, failed: (error: unknown) => void): Promise<void> => {
    const asked = opening
    const stillOpen = () => asked !== null && asked === opening
    return answer.then(
      (answer) => {
        if (stillOpen()) answered(answer)
      },
      (error: unknown) => {
        if (stillOpen() && !onSessionEnded(error)) failed(error)
      },
    )
  }

  /** From now on answers count, but none asked for earlier. */
  const startOpening = () => {
    opening = {}
  }

  const close = () => {
    opening = null
    clearTimeout(slipTimer)
  }

  /**
   * Sends a change to Vikunja. Nothing on screen changes until Vikunja has
   * accepted it; then `send`'s result applies Vikunja's answer and a confirmation slip shows. If
   * Vikunja refuses or can't be reached, an error slip says why and the card stays as it is.
   * Resolves to whether Vikunja accepted all of it (false too if nobody is waiting any more, as the catalogue was closed), and never rejects.
   */
  const change = async (send: () => Promise<Accepted>, slips: SlipTexts): Promise<boolean> => {
    const state = ready()
    if (!state || state.saving) return false
    update((s) => ({ ...s, saving: true }))
    let all = false
    await whenAnswered(
      send(),
      (accepted) => {
        all = accepted.slip?.kind !== 'error'
        update((s) => ({ ...accepted.apply(s), saving: false, slip: accepted.slip ?? slip('confirmation', slips.confirmation ?? 'Saved.') }))
      },
      (error) => update((s) => ({ ...s, saving: false, slip: slip('error', `${slips.failure}: ${failureReason(error)}.`) })),
    )
    return all
  }

  /** Sends a change of the card on view, as `change` does. */
  const changeCard = (send: (card: Card) => Promise<Accepted>, slips: SlipTexts): Promise<boolean> => {
    const state = ready()
    const card = state && onView(state).card
    return card ? change(() => send(card), slips) : Promise.resolve(false)
  }

  /** A read for the screen to show, which also hears of a failure; if that is because the session ended, the user is sent to log in. */
  const reading = <T,>(read: Promise<T>): Promise<T> => {
    void whenAnswered(read, () => {}, () => {})
    return read
  }

  return {
    current: () => current,
    subscribe(tell: () => void) {
      subscribers.add(tell)
      return () => subscribers.delete(tell)
    },
    ready, set, update, whenAnswered, startOpening, close, change, changeCard, reading,
  }
}
