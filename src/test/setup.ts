import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { cleanup } from '@testing-library/react'
import { fake, server } from './fakeVikunja'

// jsdom has no layout, so no scrollIntoView; tests spy on this stub.
Element.prototype.scrollIntoView ??= function scrollIntoView() {}
// Nor measures of text or what is at a point, which the rich-text editor asks for.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList
Range.prototype.getBoundingClientRect ??= () => new DOMRect()
document.elementFromPoint ??= () => null
// Nor object URLs, which images loaded as attachments use.
let objectUrls = 0
URL.createObjectURL ??= () => `blob:fake/${++objectUrls}`
URL.revokeObjectURL ??= () => {}

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  cleanup()
  const violations = fake.takeViolations()
  fake.reset()
  server.resetHandlers()
  server.events.removeAllListeners()
  if (violations.length) {
    throw new Error('Forbidden calls to Vikunja:\n' + violations.join('\n'))
  }
})
afterAll(() => server.close())
