// Signing in to the Cyberdog cloud: e-mail and password, then a 6-digit code e-mailed by the server; signing out and
// deleting the account. Each call shows the account as the main process returns it.
import { api } from '../../services/api'
import { useAccount } from '../workspace/account-store'

export type SignInMode = 'signin' | 'signup'

export interface Credentials {
  email: string
  password: string
  /** sign-up: the password typed twice */
  confirm: string
}

const show = (state: unknown): void => useAccount().show(state)

export async function submitCredentials(mode: SignInMode, { email, password, confirm }: Credentials): Promise<void> {
  if (mode === 'signup' && password !== confirm) throw new Error('password_mismatch')
  show(await api.invoke(mode === 'signup' ? 'account:sign-up' : 'account:sign-in', { email, password }))
}

export const verifyCode = async (code: string): Promise<void> => show(await api.invoke('account:verify-code', { code }))

export const resendCode = async (): Promise<void> => show(await api.invoke('account:resend-code'))

export const cancelPending = async (): Promise<void> => show(await api.invoke('account:cancel-pending'))

export const signOut = async (): Promise<void> => show(await api.invoke('account:sign-out'))

export const deleteAccount = async (): Promise<void> => show(await api.invoke('account:delete'))

/** the code field keeps 6 digits */
export const codeDigits = (value: string): string => value.replace(/\D/g, '').slice(0, 6)
