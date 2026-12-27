import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { cleanup, configure } from '@testing-library/react'
import { fake, server } from './fakeVikunja'
import { fakeMatchMedia, resetMedia } from './media'
import { fakeVisualViewport, resetVisiblePart } from './visiblePart'

// How long `findBy…` and `waitFor` wait: the default of a second is too short on a busy computer.
configure({ asyncUtilTimeout: 5000 })

// jsdom has no layout, so no scrollIntoView; tests spy on this stub.
Element.prototype.scrollIntoView ??= function scrollIntoView() {}
// Nor measures of text or what is at a point, which the rich-text editor asks for.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList
Range.prototype.getBoundingClientRect ??= () => new DOMRect()
document.elementFromPoint ??= () => null
// Nor media queries.
window.matchMedia ??= fakeMatchMedia
// Nor a visual viewport.
window.visualViewport ??= fakeVisualViewport
// Nor modal dialogs: this opens one and, once closed, puts the focus back as a browser does, but doesn't keep the rest of the page from being used.
const focusedBefore = new WeakMap<HTMLDialogElement, Element | null>()
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  focusedBefore.set(this, document.activeElement)
  this.open = true
}
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.open = false
  const before = focusedBefore.get(this)
  if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
}
// Nor object URLs, which images loaded as attachments use.
let objectUrls = 0
URL.createObjectURL ??= () => `blob:fake/${++objectUrls}`
URL.revokeObjectURL ??= () => {}

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  cleanup()
  resetMedia()
  resetVisiblePart()
  const violations = fake.takeViolations()
  fake.reset()
  server.resetHandlers()
  server.events.removeAllListeners()
  if (violations.length) {
    throw new Error('Forbidden calls to Vikunja:\n' + violations.join('\n'))
  }
})
afterAll(() => server.close())
