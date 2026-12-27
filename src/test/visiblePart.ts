import { act } from '@testing-library/react'

const WHOLE = { offsetTop: 0, height: 852, width: 393 }
const visiblePart = Object.assign(new EventTarget(), WHOLE)

/** jsdom has no `visualViewport`: this says which part of the page can be seen, the whole of it unless a test says otherwise. */
export const fakeVisualViewport = visiblePart as unknown as VisualViewport

/**
 * What an iPhone does when the on-screen keyboard opens or the page is then scrolled: the page keeps its size, `offsetTop` of it is
 * pushed off the top of the screen, and `height` is left to see. Read in the CSSOM View specification; tests can't tell what a real iPhone does.
 */
export function showOnly({ offsetTop, height }: { offsetTop: number; height: number }) {
  act(() => {
    const resized = visiblePart.height !== height
    Object.assign(visiblePart, { offsetTop, height })
    visiblePart.dispatchEvent(new Event(resized ? 'resize' : 'scroll'))
  })
}

/** The keyboard is put away. */
export const showWhole = () => showOnly(WHOLE)

export function resetVisiblePart() {
  Object.assign(visiblePart, WHOLE)
}
