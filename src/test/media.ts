/** Whether the fake device is a phone held upright; a desk unless a test says otherwise. */
let phone = false
/** Whether the app was opened from the home screen, without a browser around it. */
let homeScreen = false
/** Whether the fake device's user has Reduce Motion on. It is, unless a test says otherwise: jsdom plays no animation, so nothing that moves would ever arrive. */
let reduced = true
const asked = new Set<EventTarget>()

function answer(query: string): boolean {
  if (query.includes('prefers-reduced-motion: reduce')) return reduced
  if (query.includes('display-mode: standalone')) return homeScreen
  return phone && query.includes('pointer: coarse')
}

/** jsdom has no media queries: this answers the app's own as the fake device would. */
export function fakeMatchMedia(query: string): MediaQueryList {
  const list = new EventTarget()
  Object.defineProperty(list, 'matches', { get: () => answer(query) })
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

/** The app is on a phone held upright, opened from its home screen. */
export function onHomeScreen() {
  homeScreen = true
  turnInto(true)
}

export function resetMedia() {
  phone = false
  homeScreen = false
  reduced = true
  asked.clear()
}
