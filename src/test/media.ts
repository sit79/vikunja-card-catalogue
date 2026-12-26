/** Whether the fake device is a phone held upright; a desk unless a test says otherwise. */
let phone = false
/** Whether the fake device's user has Reduce Motion on. It is, unless a test says otherwise: jsdom plays no animation, so nothing that moves would ever arrive. */
let reduced = true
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

/** The user has Reduce Motion off, so things move; jsdom doesn't say when they have arrived. */
export function allowMotion() {
  reduced = false
  tellAll()
}

/** The app is on a phone held upright: a narrow screen, used with a finger. */
export const onPhone = () => turnInto(true)
/** The phone is turned on its side, which gives the desktop layout. */
export const onItsSide = () => turnInto(false)

export function resetMedia() {
  phone = false
  reduced = true
  asked.clear()
}
