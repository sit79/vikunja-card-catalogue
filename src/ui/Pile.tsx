import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { DRAG_PER_DEGREE, type Direction, type Dragged } from './useCardGestures'
import { useReducedMotion } from './useMedia'

/** Where a card lies in the pile. Only the one on view can be used. */
export type Place = 'behind' | 'on view' | 'leaving'

/** A card that is moving out of the way: to the left (1) or to the right (-1), from as far as the finger had dragged it. */
interface Leaving<T> {
  key: number
  shows: T
  direction: Direction
  x: number
}

interface State<T> {
  /** What the card on view is known by; null while there is none. */
  topId: string | number | null
  /** Each card put on the pile gets a key of its own, which it keeps from lying behind until it has left. */
  key: number
  lastKey: number
  /** How the card on view is moving, if it is. The names are classes in the styles. */
  moving: 'turning' | 'coming' | null
  /** How much of the way the finger had already uncovered the card that is coming (0 to 1). */
  uncovered: number
  /** The card behind, during a swipe; `springing` while the one on view springs back over it. */
  behind: { key: number; id: string | number; shows: T; springing: boolean } | null
  /** The last one to leave first. */
  leaving: Leaving<T>[]
  /** How the card on view leaves when the next one comes on view, if that has been said. */
  going: { direction: Direction; dragged: Dragged } | null
}

const NOT_DRAGGED: Dragged = { x: 0, share: 0 }

interface Options<T> {
  /** What is on view: anything the caller can draw a card from. */
  top: T | null
  idOf(shows: T): string | number
  /** Where the card on view goes when another takes its place and `go` hasn't said; without it that happens in place. */
  otherwise?: Direction
  /** The typewriter lies over the pile: nothing moves, nor does what comes on view under it. */
  covered: boolean
}

/**
 * A pile of cards with one on view. When another comes on view, it lies behind already and the one
 * before moves out of the way. The first card is simply there, also after the pile was empty.
 */
export function usePile<T>({ top, idOf, otherwise, covered }: Options<T>) {
  const reducedMotion = useReducedMotion()
  const topId = top === null ? null : idOf(top)
  const [state, setState] = useState<State<T>>({ topId, key: 0, lastKey: 0, moving: null, uncovered: 0, behind: null, leaving: [], going: null })
  // What was drawn last, which is what leaves when another card comes on view.
  const drawn = useRef({ top, covered })
  useLayoutEffect(() => {
    drawn.current = { top, covered }
  })

  if (topId !== state.topId) {
    const going = state.going ?? (otherwise ? { direction: otherwise, dragged: NOT_DRAGGED } : null)
    const before = drawn.current.top
    const next: State<T> = { ...state, topId, moving: null, uncovered: 0, behind: null, leaving: [], going: null }
    if (going && before !== null && top !== null && !covered && !drawn.current.covered) {
      const wasBehind = state.behind?.id === topId ? state.behind.key : null
      next.key = wasBehind ?? state.lastKey + 1
      next.lastKey = Math.max(state.lastKey, next.key)
      if (!reducedMotion) {
        next.moving = 'coming'
        next.uncovered = going.dragged.share
        next.leaving = [{ key: state.key, shows: before, direction: going.direction, x: going.dragged.x }, ...state.leaving]
      }
    }
    setState(next)
  } else if ((covered && state.behind) || ((covered || reducedMotion) && (state.moving || state.leaving.length || state.behind?.springing))) {
    setState({ ...state, moving: null, behind: null, leaving: [] })
  }

  return {
    ...state,
    top,
    /** Lays a card behind the one on view, for the finger to uncover. */
    uncover: (shows: T) =>
      setState((s) => {
        const id = idOf(shows)
        if (s.behind?.id === id) return { ...s, behind: { ...s.behind, springing: false } }
        return { ...s, lastKey: s.lastKey + 1, behind: { key: s.lastKey + 1, id, shows, springing: false } }
      }),
    /** The card on view was let go too early. The one behind goes away once it is covered again: at once, unless the card on view has to spring back. */
    letBack: (springs: boolean) =>
      setState((s) => (s.behind ? { ...s, behind: springs && !reducedMotion ? { ...s.behind, springing: true } : null } : s)),
    /** The card on view has sprung back. */
    sprungBack: () => setState((s) => (s.behind?.springing ? { ...s, behind: null } : s)),
    /** Says which way the card on view leaves; the caller then brings the other card on view. */
    go: (direction: Direction, dragged = NOT_DRAGGED) => setState((s) => ({ ...s, going: { direction, dragged } })),
    turning: () => setState((s) => ({ ...s, moving: reducedMotion ? null : 'turning' })),
    /** The card on view has arrived, or is turned over. */
    arrived: () => setState((s) => ({ ...s, moving: null })),
    /** A card is out of the way. */
    gone: (key: number) => setState((s) => ({ ...s, leaving: s.leaving.filter((l) => l.key !== key) })),
  }
}

interface Props<T> {
  pile: ReturnType<typeof usePile<T>>
  children(shows: T, place: Place): ReactNode
}

/**
 * Draws the pile, from the back to the front. The order matters: a card keeps its element on its way
 * through the pile, and React must not have to move it, or it would lose the finger and its place in the text.
 */
export function Pile<T>({ pile, children }: Props<T>) {
  const { behind, moving, leaving } = pile
  return (
    <>
      {[
        behind && (
          <div key={behind.key} className={behind.springing ? 'lies-behind springing' : 'lies-behind'} inert aria-hidden="true">
            {children(behind.shows, 'behind')}
          </div>
        ),
        pile.top !== null && (
          <div
            key={pile.key}
            className={moving ? `on-view ${moving}` : 'on-view'}
            style={moving === 'coming' ? ({ '--uncovered': pile.uncovered } as CSSProperties) : undefined}
            onAnimationEnd={(event) => {
              // One pile can lie in another, as the continuation cards do: what moved in this one is no news to the other.
              if (!moving) return
              event.stopPropagation()
              pile.arrived()
            }}
            onTransitionEnd={(event) => event.propertyName === 'transform' && pile.sprungBack()}
          >
            {children(pile.top, 'on view')}
          </div>
        ),
        ...leaving.map((l) => (
          <div
            key={l.key}
            className={l.direction === 1 ? 'leaving leaving-left' : 'leaving leaving-right'}
            style={{ '--from-x': `${l.x}px`, '--from-tilt': `${l.x / DRAG_PER_DEGREE}deg` } as CSSProperties}
            inert
            aria-hidden="true"
            onAnimationEnd={(event) => {
              event.stopPropagation()
              pile.gone(l.key)
            }}
          >
            {children(l.shows, 'leaving')}
          </div>
        )),
      ]}
    </>
  )
}
