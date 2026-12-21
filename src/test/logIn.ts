import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/** Logs in through the login card, as the fake's default user unless told otherwise. */
export async function logIn(username = 'ada', password = 'correct horse') {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Username'), username)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Log in' }))
  return user
}
