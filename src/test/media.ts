/** Which media features the fake device has: none, as on a desk, unless a test says otherwise. */
let device = { phone: false }

/** jsdom has no media queries: this answers the app's own as the fake device would. */
export function fakeMatchMedia(query: string): MediaQueryList {
  const matches = device.phone && query.includes('pointer: coarse')
  return Object.assign(new EventTarget(), { matches, media: query, onchange: null, addListener() {}, removeListener() {} }) as MediaQueryList
}

/** The test runs on a phone: a narrow screen, used with a finger. */
export function onPhone() {
  device = { phone: true }
}

export function resetMedia() {
  device = { phone: false }
}
