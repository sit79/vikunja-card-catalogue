import type { Priority } from '../catalogue/types'

/** The coloured clip on a High, Urgent or DO NOW card, and on its tab; nothing for other priorities. */
export function SignalClip({ priority, className }: { priority: Priority; className: string }) {
  if (!priority.clip) return null
  return <span role="img" aria-label={`Signal clip: ${priority.name}`} className={className} style={{ background: priority.clip }} />
}
