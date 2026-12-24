import { versionLine } from '../catalogue/mapping'

/** Which version of the catalogue this is, like the printer's line at the foot of a form. */
export function VersionLine({ version }: { version: string | null }) {
  return <p className="version">{versionLine(version)}</p>
}
