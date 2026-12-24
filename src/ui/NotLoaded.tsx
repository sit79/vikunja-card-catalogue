interface Props {
  onTryAgain(): void
}

/** Shown in place of the catalogue when Vikunja couldn't be reached to open it. */
export function NotLoaded({ onTryAgain }: Props) {
  return (
    <div className="status">
      <p role="alert">The catalogue could not be loaded from Vikunja.</p>
      <button type="button" className="btn" onClick={onTryAgain}>Try again</button>
    </div>
  )
}
