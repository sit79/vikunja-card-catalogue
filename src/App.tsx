import { useCallback, useEffect, useState } from 'react'
import { noWithdrawalCabinet, type WithdrawalCabinetSetting } from './catalogue/store'
import { useCatalogue } from './catalogue/useCatalogue'
import { CabinetView } from './ui/CabinetView'
import { LoginCard } from './ui/LoginCard'
import { NotLoaded } from './ui/NotLoaded'
import { createVikunjaClient, SessionEndedError, type LoginCredentials, type VikunjaClient } from './vikunja/client'

/** `unknown`: Vikunja couldn't be asked whether there still is a session. */
type Session = 'starting' | 'unknown' | 'loggedOut' | 'loggedIn'

function Catalogue({ client, onSessionEnded, onLogout, withdrawalCabinet, version }: {
  client: VikunjaClient
  onSessionEnded(error: unknown): boolean
  onLogout(): Promise<void>
  withdrawalCabinet: WithdrawalCabinetSetting
  version: string | null
}) {
  const catalogue = useCatalogue(client, onSessionEnded, withdrawalCabinet)
  return <CabinetView catalogue={catalogue} onLogout={onLogout} version={version} />
}

export function App({ withdrawalCabinet = noWithdrawalCabinet, version = null }: {
  withdrawalCabinet?: WithdrawalCabinetSetting
  /** What git says about the commit the app was built from; null if there is nothing to say. */
  version?: string | null
}) {
  // One client per app instance: a reload starts with no access token in memory.
  const [client] = useState(createVikunjaClient)
  const [session, setSession] = useState<Session>('starting')
  // Goes up when the user asks to try again.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    client.refresh().then(
      (ok) => live && setSession(ok ? 'loggedIn' : 'loggedOut'),
      () => live && setSession('unknown'),
    )
    return () => {
      live = false
    }
  }, [attempt, client])

  const tryAgain = useCallback(() => {
    setSession('starting')
    setAttempt((n) => n + 1)
  }, [])

  const login = useCallback(async (credentials: LoginCredentials) => {
    await client.login(credentials)
    setSession('loggedIn')
  }, [client])

  const logout = useCallback(async () => {
    // If this fails, the refresh cookie still works and the app can't remove it: the user stays logged in.
    await client.logout()
    setSession('loggedOut')
  }, [client])

  const onSessionEnded = useCallback((error: unknown) => {
    if (!(error instanceof SessionEndedError)) return false
    setSession('loggedOut')
    return true
  }, [])

  if (session === 'starting') return <p className="status" role="status">Opening the catalogue…</p>
  if (session === 'unknown') return <NotLoaded onTryAgain={tryAgain} />
  if (session === 'loggedOut') return <LoginCard onLogin={login} version={version} />
  return <Catalogue client={client} onSessionEnded={onSessionEnded} onLogout={logout} withdrawalCabinet={withdrawalCabinet} version={version} />
}
