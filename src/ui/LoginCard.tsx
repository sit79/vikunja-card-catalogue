import { useState, type FormEvent } from 'react'
import { ErrorCode, VikunjaError, type LoginCredentials } from '../vikunja/client'
import { VersionLine } from './VersionLine'

interface Props {
  onLogin(credentials: LoginCredentials): Promise<void>
  version: string | null
}

function messageFor(error: unknown, askedForTotp: boolean): { text: string; needsTotp?: boolean } {
  if (error instanceof VikunjaError) {
    if (error.code === ErrorCode.WrongUsernameOrPassword) return { text: 'Wrong username or password.' }
    if (error.code === ErrorCode.InvalidTotpPasscode) {
      return askedForTotp
        ? { text: 'That code didn’t work. Try the current one.', needsTotp: true }
        : { text: 'Enter the code from your authenticator app.', needsTotp: true }
    }
    if (error.code === ErrorCode.AccountDisabled) return { text: 'This Vikunja account is disabled.' }
    return { text: `Vikunja refused the login: ${error.message}` }
  }
  return { text: 'Vikunja could not be reached. Check your connection and try again.' }
}

/** The login card: a ruled index card asking for the Vikunja username and password. */
export function LoginCard({ onLogin, version }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [totp, setTotp] = useState('')
  const [needsTotp, setNeedsTotp] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      await onLogin({ username, password, totpPasscode: needsTotp ? totp : undefined })
    } catch (error) {
      const m = messageFor(error, needsTotp)
      setMessage(m.text)
      if (m.needsTotp) setNeedsTotp(true)
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <form className="card ruled login-card" onSubmit={(event) => void submit(event)} aria-labelledby="login-heading">
        <h1 id="login-heading" className="card-heading">Card Catalogue</h1>
        <p className="typed">Sign in with your Vikunja account.</p>
        <label className="typed" htmlFor="username">Username</label>
        <input id="username" className="field" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        <label className="typed" htmlFor="password">Password</label>
        <input id="password" className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {needsTotp && (
          <>
            <label className="typed" htmlFor="totp">Two-factor code</label>
            <input id="totp" className="field" inputMode="numeric" autoComplete="one-time-code" value={totp} onChange={(e) => setTotp(e.target.value)} required autoFocus />
          </>
        )}
        {message && <p role="alert" className="pencil login-message">{message}</p>}
        <button type="submit" className="btn" disabled={busy}>Log in</button>
        <VersionLine version={version} />
      </form>
    </main>
  )
}
