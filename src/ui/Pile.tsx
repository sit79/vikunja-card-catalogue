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
  /** Which card lies behind, during a swipe; `springing` while the one on view springs back over it. */
  behind: { key: number; id: string | number; direction: Direction; springing: boolean } | null
  /** The last one to leave first. */
  leaving: Leaving<T>[]
  /** How the card on view leaves when the next one comes on view, if that has been said. */
  going: { direction: Direction; dragged: Dragged } | null
}

/** The animation in the styles by which a card moves, to tell its end from that of a card in a pile inside or around this one. */
const ANIMATIONS = { turning: 'turnOver', coming: 'comeForward' }
const isLeaving = (animationName: string) => /^leave(Left|Right)$/.test(animationName)

const NOT_DRAGGED: Dragged = { x: 0, share: 0 }

interface Options<T> {
  /** What is on view: anything the caller can draw a card from. */
  top: T | null
  /** The next (1) or previous (-1) card, which a swipe uncovers; null if there is none. */
  neighbour(direction: Direction): T | null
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
export function usePile<T>({ top, neighbour, idOf, otherwise, covered }: Options<T>) {
  const reducedMotion = useReducedMotion()
  const topId = top === null ? null : idOf(top)
  const [state, setState] = useState<State<T>>({ topId, key: 0, lastKey: 0, moving: null, uncovered: 0, behind: null, leaving: [], going: null })
  // What was drawn last, which is what leaves when another card comes on view.
  const drawn = useRef({ top, covered })
  useLayoutEffect(() => {
    drawn.current = { top, covered }
  })

  // Looked up anew each time: a change may be saved while it lies there, or take it out of the drawer.
  const shownBehind = state.behind && neighbour(state.behind.direction)
  const behindId = shownBehind && idOf(shownBehind)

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
  } else if (state.behind && state.behind.id !== behindId) {
    const another = behindId === null ? null : { ...state.behind, key: state.lastKey + 1, id: behindId }
    setState({ ...state, lastKey: state.lastKey + 1, behind: another })
  }

  return {
    key: state.key,
    moving: state.moving,
    uncovered: state.uncovered,
    leaving: state.leaving,
    top,
    behind: state.behind && shownBehind && { key: state.behind.key, shows: shownBehind, springing: state.behind.springing },
    /** Lays the next or previous card behind the one on view, if there is one; null: none. The card on view stops moving by itself, to follow the finger. */
    uncover(direction: Direction | null) {
      const shows = direction && neighbour(direction)
      setState((s) => {
        const still = { ...s, moving: null }
        if (!direction || !shows) return { ...still, behind: null }
        const id = idOf(shows)
        if (s.behind?.id === id) return { ...still, behind: { ...s.behind, direction, springing: false } }
        return { ...still, lastKey: s.lastKey + 1, behind: { key: s.lastKey + 1, id, direction, springing: false } }
      })
    },
    /** The card on view was let go too early and springs back; the one behind stays until it is covered again. */
    letBack: () => setState((s) => ({ ...s, behind: s.behind && !reducedMotion ? { ...s.behind, springing: true } : null })),
    /** The card on view has sprung back. */
    sprungBack: () => setState((s) => (s.behind?.springing ? { ...s, behind: null } : s)),
    /** Says which way the card on view leaves; the caller then brings the other card on view. */
    go: (direction: Direction, dragged = NOT_DRAGGED) => setState((s) => ({ ...s, going: { direction, dragged } })),
    turning: () => setState((s) => ({ ...s, behind: null, moving: reducedMotion ? null : 'turning' })),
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
            style={moving === 'coming' ? ({ '--away': pile.uncovered } as CSSProperties) : undefined}
            onAnimationEnd={(event) => {
              if (moving && event.animationName === ANIMATIONS[moving]) pile.arrived()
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
              if (!isLeaving(event.animationName)) return
              // The continuation cards are a pile in this one: one of them that has left is no news to the card around it.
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
