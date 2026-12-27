/**
 * Leo's nine main stars as seen in the sky, on the knob's 52 by 52: their catalogue coordinates (J2000) on a flat map around the
 * figure's middle, 1.17 to a degree. The radius goes with the brightness. The punch left ovals: `uneven` says
 * how far from round, `turn` at which angle, in degrees.
 */
const STARS = [
  { name: 'Rasalas', x: 40.7, y: 17, radius: 1.1, uneven: 0.08, turn: 70 },
  { name: 'Epsilon', x: 42.9, y: 19.5, radius: 1.46, uneven: 0.1, turn: 20 },
  { name: 'Adhafera', x: 34.4, y: 20.6, radius: 1.28, uneven: 0.06, turn: 110 },
  { name: 'Algieba', x: 33.6, y: 24.8, radius: 1.85, uneven: 0.09, turn: 40 },
  { name: 'Eta', x: 37.4, y: 28.3, radius: 1.26, uneven: 0.1, turn: 150 },
  { name: 'Regulus', x: 37.4, y: 34.1, radius: 2.11, uneven: 0.07, turn: 80 },
  { name: 'Zosma', x: 18.7, y: 24.1, radius: 1.63, uneven: 0.1, turn: 100 },
  { name: 'Chertan', x: 18.4, y: 30.1, radius: 1.32, uneven: 0.08, turn: 30 },
  { name: 'Denebola', x: 8.2, y: 30.6, radius: 1.79, uneven: 0.09, turn: 130 },
]

/** The stars of Leo, punched into the brass knob by hand. Only decoration. */
export function StarsOfLeo() {
  // The light comes from the upper left, so the lip and what shows of the floor lie a little to the lower right of the hole.
  return (
    <svg viewBox="0 0 52 52" aria-hidden="true">
      {STARS.map(({ name, x, y, radius, uneven, turn }) => {
        const mark = { rx: radius * (1 + uneven), ry: radius * (1 - uneven) }
        return (
          <g key={name} className="star">
            <ellipse className="star-lip" {...mark} transform={`translate(${x + 0.7} ${y + 0.8}) rotate(${turn})`} />
            <ellipse className="star-hole" {...mark} transform={`translate(${x} ${y}) rotate(${turn})`} />
            <ellipse className="star-floor" rx={mark.rx * 0.55} ry={mark.ry * 0.55} transform={`translate(${x + 0.45} ${y + 0.5}) rotate(${turn})`} />
          </g>
        )
      })}
    </svg>
  )
}

/** When the beam in the styles (`beam`, 1.1 s) reaches a star, in ms: it goes from left to right, and leans, so that its lower end comes later. */
const reachedAt = (x: number, y: number) => Math.round(150 + (x + (y - 26) * Math.tan((24 * Math.PI) / 180)) * 12.6)

/** The stars lighting up one after the other while the beam of sunlight passes over them. */
export function StarGlints() {
  return (
    <svg className="glints" viewBox="0 0 52 52" aria-hidden="true">
      {STARS.map(({ name, x, y, radius }) => {
        const [far, near] = [radius * 2.3 + 1, radius * 0.42]
        return (
          <path
            key={name}
            className="glint"
            style={{ animationDelay: `${reachedAt(x, y)}ms` }}
            d={`M${x} ${y - far}L${x + near} ${y - near}L${x + far} ${y}L${x + near} ${y + near}L${x} ${y + far}L${x - near} ${y + near}L${x - far} ${y}L${x - near} ${y - near}Z`}
          />
        )
      })}
    </svg>
  )
}
