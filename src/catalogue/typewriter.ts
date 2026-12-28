/** The typewriter: retyping a card, typing a new one, and the label to put on. */
import type { VikunjaClient } from '../vikunja/client'
import type { Bucket, Label, Task } from '../vikunja/types'
import { halfDoneSlip, slip, type Changes } from './changes'
import { ChangedMeanwhileError, halfDone, NoSuchLabelError, trying, unlessItFails } from './failures'
import { holdsFields, labelChange, labelNamed, retypedFields, toCardLabel, wouldOverwrite, type Retyped, type TypedLabel } from './mapping'
import { onView, withAllShown, withBuckets, withTask } from './state'
import type { Card } from './types'

/** Whether a task's labels are still the ones on the card. */
function hasLabels(task: Task, card: Card): boolean {
  const ids = (labels: { id: number }[]) => labels.map((l) => l.id).sort((a, b) => a - b).join()
  return ids(task.labels ?? []) === ids(card.labels)
}

export function createTypewriter(client: VikunjaClient, { ready, update, change, changeCard, reading }: Changes) {
  const loadLabels = async () => (await reading(client.labels())).map(toCardLabel)

  /** The label to put on a card, as Vikunja has it now; created only if the user asked for a new one and there is none with that name yet. */
  const labelToPutOn = async (typed: TypedLabel): Promise<{ label: Label; created: boolean }> => {
    const labels = await trying('read the labels', client.labels())
    const found = typed.id === null ? labelNamed(labels, typed.name, (l) => l.title) : labels.find((l) => l.id === typed.id)
    if (found) return { label: found, created: false }
    if (typed.id === null && typed.isNew) return { label: await trying('add a label', client.createLabel(typed.name)), created: true }
    throw new NoSuchLabelError(typed.name)
  }

  const retype = async (typed: Retyped) => {
    const state = ready()
    if (!state || state.saving) return false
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
        const progress = halfDone()
        let notDone: typeof steps = []
        for (const [i, step] of steps.entries()) {
          // As long as nothing is done, a failure is one of the whole change.
          const sent = done.length ? await progress.attempt(steps.slice(i).map((s) => s.missing).join(', '), step.send) : { answer: await step.send() }
          if (!sent) {
            notDone = steps.slice(i)
            break
          }
          task = sent.answer
          done.push(step.done)
        }
        // Label calls don't return the card: read it again for its dates. If that fails, the label is saved all the same.
        if (notDone.length || !fieldsChanged) task = (await unlessItFails(() => client.task(card.id))) ?? task
        // Vikunja took the title and description after all; only its reply was lost.
        const onlyReplyLost = fieldsChanged && notDone.length === 1 && holdsFields(task, changes)
        return {
          apply: (s) => (s.buckets ? withBuckets(s, withTask(s.buckets, task)) : s),
          slip: onlyReplyLost ? undefined : halfDoneSlip(progress.slipText(done.join(', '))),
        }
      },
      { confirmation: 'Retyped.', failure: 'Card not retyped' },
    )
  }

  const typeNewCard = async (typed: Retyped) => {
    const state = ready()
    if (!state || !state.cabinet) return false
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
        const progress = halfDone()
        const create = () =>
          trying('change this cabinet', client.createTask(cabinet.id, { title: typed.title.trim(), ...(typed.description ? { description: typed.description } : {}) }))
        const created = putOn?.created ? await progress.attempt('card not typed', create) : { answer: await create() }
        if (!created) return { apply: (s) => s, slip: halfDoneSlip(progress.slipText(`New label “${putOn!.label.title}” created`)) }
        const task = created.answer
        exists = true

        // From here on the card is in Vikunja: whatever fails is named in the slip, and the rest still goes ahead.
        const readDrawers = async () =>
          (await progress.attempt('the drawers couldn’t be read again', () => trying('open this cabinet', client.bucketsWithTasks(cabinet.id, cabinet.view.id))))?.answer ?? null
        const holdsCard = (b: Bucket) => b.tasks?.some((t) => t.id === task.id) ?? false

        // Vikunja's reply doesn't say which drawer the card is in, so the drawers do.
        const first = await readDrawers()
        let buckets = first
        const target = first?.find((b) => b.id === cabinet.view.default_bucket_id)
        const elsewhere = target && !holdsCard(target)
        const move = (to: Bucket) => trying('change this card', client.moveToBucket(cabinet.id, cabinet.view.id, to.id, task.id))
        const refiled = elsewhere && (await progress.attempt(`not refiled to ${target.title}`, () => move(target))) !== null
        if (putOn) await progress.attempt(`“${putOn.label.title}” not put on`, () => trying('change this card', client.addLabelToTask(task.id, putOn.label.id)))
        // If they can't be read a second time, the first reading still shows the card, unless it was refiled since.
        if (first && (elsewhere || putOn)) buckets = (await readDrawers()) ?? (refiled ? null : first)

        const drawer = buckets?.find(holdsCard)
        const outcome = `Card #${task.index} typed${drawer ? ` and filed in ${drawer.title}` : ''}`
        return {
          apply: (s) => {
            if (s.cabinet?.id !== cabinet.id) return s
            return buckets && drawer ? { ...withBuckets(s, buckets), drawerId: drawer.id, cardId: task.id, found: null } : withAllShown(s)
          },
          slip: halfDoneSlip(progress.slipText(outcome)) ?? slip('confirmation', `${outcome}.`),
        }
      },
      { failure: 'Card not typed' },
    )
    return exists
  }

  return { loadLabels, retype, typeNewCard }
}
