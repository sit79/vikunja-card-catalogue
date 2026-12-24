/**
 * Deploy-time configuration, read at startup from `catalogue-config.json` next to the app. The file
 * is kept out of the repo (see `catalogue-config.example.json`); without it nobody has a withdrawal
 * cabinet. A later version reads the withdrawal cabinet from the user's Vikunja settings instead.
 */
import { withdrawalCabinetFor } from './catalogue/mapping'
import type { WithdrawalCabinetSetting } from './catalogue/store'

export const withdrawalCabinetFromConfig: WithdrawalCabinetSetting = async (username) => {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}catalogue-config.json`, { cache: 'no-store' })
    return response.ok ? withdrawalCabinetFor(await response.json(), username) : null
  } catch {
    return null
  }
}
