import { useCallback, useEffect, useState } from 'react'
import { noWithdrawalCabinet, useCatalogue, type WithdrawalCabinetSetting } from './catalogue/store'
import { CabinetView } from './ui/CabinetView'
import { LoginCard } from './ui/LoginCard'
import { createVikunjaClient, SessionEndedError, type LoginCredentials, type VikunjaClient } from './vikunja/client'

type Session = 'starting' | 'loggedOut' | 'loggedIn'

function Catalogue({ client, onSessionEnded, onLogout, withdrawalCabinet }: {
  client: VikunjaClient
  onSessionEnded(error: unknown): boolean
  onLogout(): Promise<void>
  withdrawalCabinet: WithdrawalCabinetSetting
}) {
  const catalogue = useCatalogue(client, onSessionEnded, withdrawalCabinet)
  return <CabinetView catalogue={catalogue} onLogout={onLogout} />
}

export function App({ withdrawalCabinet = noWithdrawalCabinet }: { withdrawalCabinet?: WithdrawalCabinetSetting }) {
  // One client per app instance: a reload starts with no access token in memory.
  const [client] = useState(createVikunjaClient)
  const [session, setSession] = useState<Session>('starting')

  useEffect(() => {
    let live = true
    client.refresh().then(
      (ok) => live && setSession(ok ? 'loggedIn' : 'loggedOut'),
      () => live && setSession('loggedOut'),
    )
    return () => {
      live = false
    }
  }, [client])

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
  if (session === 'loggedOut') return <LoginCard onLogin={login} />
  return <Catalogue client={client} onSessionEnded={onSessionEnded} onLogout={logout} withdrawalCabinet={withdrawalCabinet} />
}
