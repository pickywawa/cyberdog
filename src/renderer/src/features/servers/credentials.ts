// A connection refused for its credentials: the password (or the passphrase of the key) is asked, saved, and the
// caller tries again.
import type { PublicServer } from '@shared/servers/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { formDialog } from '../../ui/dialogs/form'
import { toast, toastError } from '../../ui/toast'
import { isDrive, serverTarget } from './server-labels'
import { useServers } from './servers-store'

const AUTH_FAILED = /authentication methods failed|authentication failure/i

export const isAuthFailure = (error: unknown): boolean => error instanceof Error && AUTH_FAILED.test(error.message)

function secretLabel(server: PublicServer): string {
  if (server.type === 's3') return t('f.secret_key')
  return ['azure', 'azurefiles'].includes(server.type ?? '') ? t('f.account_key') : t('f.pass')
}

async function saveAndRetry(draft: Parameters<ReturnType<typeof useServers>['save']>[0]): Promise<boolean> {
  try {
    await useServers().save(draft)
    return true
  } catch (error) {
    toastError(error)
    return false
  }
}

/** true when the password was given (or a drive signed in again): the connection can be tried again */
export async function askPassword(server: PublicServer): Promise<boolean> {
  // a cloud drive whose sign-in expired signs in again in the browser (not a first sign-in that failed)
  if (isDrive(server)) return server.hasPass && saveAndRetry({ ...server, resetAuth: true })
  if (server.vaultId) {
    toast(t('vault.ssh_failed'), true)
    return false
  }
  const values = await formDialog(
    t('pw.title', { target: serverTarget(server) }),
    [{ name: 'pass', label: secretLabel(server), type: 'password' }],
    t('btn.connect'),
  )
  const pass = String(values?.pass ?? '')
  return !!pass && saveAndRetry({ ...server, pass })
}

const pendingUnlocks = new Map<string, Promise<boolean>>()

async function askPassphrase(server: PublicServer): Promise<boolean> {
  for (;;) {
    const values = await formDialog(
      t('keys.unlock'),
      [{ name: 'passphrase', type: 'password', label: t('keys.passphrase_unlock') }],
      t('btn.connect'),
    )
    if (!values) return false
    try {
      await api.invoke('keys:unlock', server.id, String(values.passphrase))
      return true
    } catch (error) {
      toastError(error)
    }
  }
}

/** The key of the server needs its passphrase: asked once even when several connections wait for it. */
export function unlockServerKey(server: PublicServer, error: unknown): Promise<boolean> {
  if (!(error instanceof Error) || !error.message.includes('KEY_PASSPHRASE_REQUIRED')) return Promise.resolve(false)
  const pending = pendingUnlocks.get(server.id)
  if (pending) return pending
  const unlock = askPassphrase(server).finally(() => pendingUnlocks.delete(server.id))
  pendingUnlocks.set(server.id, unlock)
  return unlock
}

/** Runs `connect` again while the credentials asked are given. */
export async function withCredentials<T>(server: PublicServer, connect: () => Promise<T>): Promise<T> {
  for (;;) {
    try {
      return await connect()
    } catch (error) {
      if (await unlockServerKey(server, error)) continue
      if (isAuthFailure(error) && (await askPassword(server))) continue
      throw error
    }
  }
}
