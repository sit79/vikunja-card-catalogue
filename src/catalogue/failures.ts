/**
 * What went wrong with a call to Vikunja, in words for the error slip, and what is left of a change
 * that takes several calls when one of them fails.
 */
import { ErrorCode, SessionEndedError, VikunjaError } from '../vikunja/client'

/** The card (or the pencil note) was changed in Vikunja since the catalogue read it, so saving would overwrite that change. */
export class ChangedMeanwhileError extends Error {
  readonly what: 'card' | 'pencil note'
  constructor(what: 'card' | 'pencil note') {
    super(`The ${what} was changed in Vikunja meanwhile.`)
    this.name = 'ChangedMeanwhileError'
    this.what = what
  }
}

/** A related card is in none of the user's cabinets' drawers (any more), such as one in a project archived since. */
export class CardNotFoundError extends Error {
  constructor() {
    super('The card is in no drawer.')
    this.name = 'CardNotFoundError'
  }
}

/** Vikunja has no label with the name typed (any more), and the user didn't ask for a new one. */
export class NoSuchLabelError extends Error {
  readonly label: string
  constructor(label: string) {
    super(`There is no label ${label}.`)
    this.name = 'NoSuchLabelError'
    this.label = label
  }
}

/** What a call to Vikunja was trying to do, in the slip's words, and what Vikunja no longer has when it answers 404 (null: its own words say it better). */
const ATTEMPTS = {
  'open this card': 'this card',
  'change this card': 'this card',
  'look up this card': 'this card',
  'open this pencil note': 'this pencil note',
  'change this pencil note': 'this pencil note',
  'open this cabinet': 'this cabinet',
  'change this cabinet': 'this cabinet',
  'read the labels': null,
  'add a label': null,
} as const
export type Attempt = keyof typeof ATTEMPTS

/** Vikunja refused a call, with what the call was trying to do. */
class RefusedError extends Error {
  readonly attempt: Attempt
  readonly refusal: VikunjaError
  constructor(attempt: Attempt, refusal: VikunjaError) {
    super(refusal.message)
    this.name = 'RefusedError'
    this.attempt = attempt
    this.refusal = refusal
  }
}

/** Waits for a call to Vikunja; if Vikunja refuses it, the error says what it was trying to do, for `failureReason`. */
export async function trying<T>(attempt: Attempt, call: Promise<T>): Promise<T> {
  try {
    return await call
  } catch (error) {
    throw error instanceof VikunjaError ? new RefusedError(attempt, error) : error
  }
}

/** Why something didn't work, in words for the error slip. What a refused call was about is known only if it was made with `trying`; otherwise Vikunja's own words are given. */
export function failureReason(error: unknown): string {
  if (error instanceof RefusedError) {
    const { attempt, refusal } = error
    const missing = ATTEMPTS[attempt]
    if (refusal.code === ErrorCode.LabelDoesNotExist) return 'Vikunja no longer has this label'
    if (refusal.status === 403) return `you don’t have permission to ${attempt}`
    if (refusal.status === 412) return 'the drawer is full'
    if (refusal.status === 404 && missing) return `Vikunja no longer has ${missing}`
    return failureReason(refusal)
  }
  if (error instanceof VikunjaError) return `Vikunja said: ${error.message}`
  if (error instanceof ChangedMeanwhileError) return `the ${error.what} was changed in Vikunja meanwhile; copy your text and reload the page`
  if (error instanceof CardNotFoundError) return 'it isn’t in any drawer the catalogue can open'
  if (error instanceof NoSuchLabelError) return `there is no label “${error.label}”; pick “New label: ${error.label}” to add it, or empty the field`
  // fetch rejects with a TypeError when the network or the server can't be reached.
  if (error instanceof TypeError) return 'Vikunja can’t be reached'
  return 'something went wrong'
}

/** Makes a call the user needn't hear about if it fails: then it resolves to null. An ended session still rejects. */
export async function unlessItFails<T>(send: () => Promise<T>): Promise<T | null> {
  try {
    return await send()
  } catch (error) {
    if (error instanceof SessionEndedError) throw error
    return null
  }
}

/**
 * Keeps track of what is missing from a change of which a part is already done. Which call comes next, and
 * whether to go on after one that failed, is up to the caller.
 */
export function halfDone() {
  const problems: string[] = []
  return {
    /** Makes a further call. If it fails, `missing` says what is missing from the change, and it resolves to null. An ended session still rejects. */
    async attempt<T>(missing: string, send: () => Promise<T>): Promise<{ answer: T } | null> {
      try {
        return { answer: await send() }
      } catch (error) {
        if (error instanceof SessionEndedError) throw error
        problems.push(`${missing}: ${failureReason(error)}`)
        return null
      }
    },
    /** What the error slip says, given what was done; null if nothing is missing. */
    slipText: (done: string) => (problems.length ? `${done}, but ${problems.join('; ')}.` : null),
  }
}
