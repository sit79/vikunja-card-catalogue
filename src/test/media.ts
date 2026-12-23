/** Whether the fake device is a phone held upright; a desk unless a test says otherwise. */
let phone = false
const asked = new Set<EventTarget>()

/** jsdom has no media queries: this answers the app's own as the fake device would. */
export function fakeMatchMedia(query: string): MediaQueryList {
  const list = new EventTarget()
  Object.defineProperty(list, 'matches', { get: () => phone && query.includes('pointer: coarse') })
  asked.add(list)
  return list as MediaQueryList
}

function turnInto(isPhone: boolean) {
  phone = isPhone
  asked.forEach((list) => list.dispatchEvent(new Event('change')))
}

/** The app is on a phone held upright: a narrow screen, used with a finger. */
export const onPhone = () => turnInto(true)
/** The phone is turned on its side, which gives the desktop layout. */
export const onItsSide = () => turnInto(false)

export function resetMedia() {
  phone = false
  asked.clear()
}
