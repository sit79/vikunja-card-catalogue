/**
 * Deploy-time configuration, read at startup from `catalogue-config.json` next to the app. The file
 * is kept out of the repo (see `catalogue-config.example.json`); without it nobody has a withdrawal
 * cabinet. A later version reads the withdrawal cabinet from the user's Vikunja settings instead.
 */
import { withdrawalCabinetFor } from './catalogue/mapping'
import type { WithdrawalCabinetSetting } from './catalogue/store'

/** Put in by the build; see `vite.config.ts`. */
declare const __VERSION_FROM_GIT__: string | null
export const versionFromGit = __VERSION_FROM_GIT__

export const withdrawalCabinetFromConfig: WithdrawalCabinetSetting = async (username) => {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}catalogue-config.json`, { cache: 'no-store' })
    return response.ok ? withdrawalCabinetFor(await response.json(), username) : null
  } catch {
    return null
  }
}
