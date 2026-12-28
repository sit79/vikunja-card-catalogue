import { useEffect, useState } from 'react'
import type { VikunjaClient } from '../vikunja/client'
import { createCatalogue, type Catalogue, type WithdrawalCabinetSetting } from './store'

/** The catalogue for a component: open as long as the component is there, which draws again whenever its state changes. What it is given the first time stays for its life. */
export function useCatalogue(
  client: VikunjaClient,
  onSessionEnded: (error: unknown) => boolean,
  withdrawalCabinet: WithdrawalCabinetSetting,
): Catalogue {
  const [store] = useState(() => createCatalogue(client, onSessionEnded, withdrawalCabinet))
  // React's own state and not `useSyncExternalStore`, which draws at once: an answer that ends a save would then be
  // drawn before what the component does on it, and the typewriter would work again for a moment before it is put away.
  const [state, setState] = useState(store.current)
  useEffect(() => {
    const unsubscribe = store.subscribe(() => setState(store.current()))
    store.open()
    return () => {
      unsubscribe()
      store.close()
    }
  }, [store])
  return { ...store.actions, state }
}
