import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { cleanup } from '@testing-library/react'
import { fake, server } from './fakeVikunja'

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
