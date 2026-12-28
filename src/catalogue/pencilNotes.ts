/** Pencil notes: reading them, adding, crossing out, uncrossing and editing them. */
import type { VikunjaClient } from '../vikunja/client'
import type { Comment } from '../vikunja/types'
import { slip, type Changes, type SlipTexts } from './changes'
import { ChangedMeanwhileError, trying, unlessItFails } from './failures'
import { toPencilNote } from './mapping'
import { onView, withBuckets, withComment, withTask } from './state'
import type { Card, PencilNote } from './types'
import { crossOut, editedPencilNote, isCrossedOut, isEmptyPencilNote, uncross } from './vikunjaHtml'

export function createPencilNotes(client: VikunjaClient, { ready, update, changeCard, reading }: Changes) {
  const loadPencilNotes = async (cardId: number) => {
    const userId = ready()?.userId ?? 0
    return (await reading(trying('open this card', client.comments(cardId)))).map((c) => toPencilNote(c, userId))
  }

  /** Writes a pencil note of the card on view, then reads the card again: Vikunja moves its last change. */
  const savePencilNote = (send: (card: Card) => Promise<Comment>, slips: SlipTexts) =>
    changeCard(async (card) => {
      const comment = await send(card)
      // If this fails, the pencil note is saved all the same; the card's dates catch up when the drawers are next read.
      const task = await unlessItFails(() => client.task(card.id))
      return {
        apply: (s) => ({
          ...(s.buckets ? withBuckets(s, withComment(task ? withTask(s.buckets, task) : s.buckets, card.id, comment)) : s),
          pencilNoteSaves: s.pencilNoteSaves + 1,
        }),
      }
    }, slips)

  const addPencilNote = async (html: string) => {
    const state = ready()
    return savePencilNote((card) => trying('change this card', client.addComment(card.id, html)), {
      confirmation: `Pencil note added to card #${state && onView(state).card?.number}.`,
      failure: 'Pencil note not added',
    })
  }

  const toggleCrossedOut = (note: PencilNote) => {
    const crossed = isCrossedOut(note.html)
    void savePencilNote(async (card) => {
      // As Vikunja has it now: it may have been edited since the back was turned.
      const { comment } = await trying('open this pencil note', client.comment(card.id, note.id))
      return trying('change this pencil note', client.updateComment(card.id, note.id, crossed ? uncross(comment) : crossOut(comment)))
    }, {
      confirmation: crossed ? 'Pencil note uncrossed.' : 'Pencil note crossed out.',
      failure: crossed ? 'Pencil note not uncrossed' : 'Pencil note not crossed out',
    })
  }

  const editPencilNote = async (note: PencilNote, typed: string | null) => {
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
  }

  return { loadPencilNotes, addPencilNote, toggleCrossedOut, editPencilNote }
}
