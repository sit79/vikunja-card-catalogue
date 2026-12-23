/** Whether the fake device is a phone held upright; a desk unless a test says otherwise. */
let phone = false
/** Whether the fake device's user has Reduce Motion on. */
let reduced = false
const asked = new Set<EventTarget>()

/** jsdom has no media queries: this answers the app's own as the fake device would. */
export function fakeMatchMedia(query: string): MediaQueryList {
  const list = new EventTarget()
  Object.defineProperty(list, 'matches', { get: () => (query.includes('prefers-reduced-motion: reduce') ? reduced : phone && query.includes('pointer: coarse')) })
  asked.add(list)
  return list as MediaQueryList
}

function tellAll() {
  asked.forEach((list) => list.dispatchEvent(new Event('change')))
}

function turnInto(isPhone: boolean) {
  phone = isPhone
  tellAll()
}

/** The user turns Reduce Motion on in the system settings. */
export function reduceMotion() {
  reduced = true
  tellAll()
}

/** The app is on a phone held upright: a narrow screen, used with a finger. */
export const onPhone = () => turnInto(true)
/** The phone is turned on its side, which gives the desktop layout. */
export const onItsSide = () => turnInto(false)

export function resetMedia() {
  phone = false
  reduced = false
  asked.clear()
}
