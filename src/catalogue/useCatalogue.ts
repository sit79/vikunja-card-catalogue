import { useEffect, useState, useSyncExternalStore } from 'react'
import type { VikunjaClient } from '../vikunja/client'
import { createCatalogue, type Catalogue, type WithdrawalCabinetSetting } from './store'

/** The catalogue for a component: open as long as the component is there, which draws again whenever its state changes. What it is given the first time stays for its life. */
export function useCatalogue(
  client: VikunjaClient,
  onSessionEnded: (error: unknown) => boolean,
  withdrawalCabinet: WithdrawalCabinetSetting,
): Catalogue {
  const [store] = useState(() => createCatalogue(client, onSessionEnded, withdrawalCabinet))
  useEffect(() => {
    store.open()
    return store.close
  }, [store])
  const state = useSyncExternalStore(store.subscribe, store.current)
  return { ...store.actions, state }
}
