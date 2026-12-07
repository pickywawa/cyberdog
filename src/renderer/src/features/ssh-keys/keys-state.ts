// The SSH keys of each server tab: the keys of this computer (generate, import, install on the server, use to
// connect, show in the file manager) and the keys the server accepts (its ~/.ssh/authorized_keys).
import type { AuthorizedKey, LocalKey } from '@shared/ops/types'
import { markRaw } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { formDialog } from '../../ui/dialogs/form'
import { errorText } from '../../ui/errors'
import { toast } from '../../ui/toast'
import { connectionId } from '../explorer/connection'
import type { ServerSession } from '../server-tab/server-session'
import { perSession } from '../server-views/session-state'
import { useServers } from '../servers/servers-store'

export interface KeysState {
  items: LocalKey[]
  remote: { path: string; items: AuthorizedKey[] } | null
  remoteError: string | null
  loaded: boolean
  busy: boolean
  error: string | null
}

export const keysOf = perSession<KeysState>(() => ({
  items: [],
  remote: null,
  remoteError: null,
  loaded: false,
  busy: false,
  error: null,
}))

function setLocalKeys(state: KeysState, items: LocalKey[]): void {
  state.items = markRaw(items)
  state.loaded = true
  state.error = null
}

async function loadRemoteKeys(session: ServerSession, state: KeysState): Promise<void> {
  try {
    state.remote = markRaw(await api.invoke('keys:remote', await connectionId(session.connection)))
    state.remoteError = null
  } catch (error) {
    state.remoteError = errorText(error)
  }
}

export async function loadKeys(session: ServerSession): Promise<void> {
  const state = keysOf(session)
  state.busy = true
  try {
    setLocalKeys(state, await api.invoke('keys:list'))
    await loadRemoteKeys(session, state)
  } catch (error) {
    state.error = errorText(error)
  } finally {
    state.busy = false
  }
}

/** runs a change of the keys, one at a time, showing its error */
async function whileBusy(state: KeysState, run: () => Promise<void>): Promise<void> {
  if (state.busy) return
  state.busy = true
  try {
    await run()
  } catch (error) {
    toast(errorText(error), true)
  } finally {
    state.busy = false
  }
}

export async function generateKey(session: ServerSession): Promise<void> {
  const state = keysOf(session)
  if (state.busy) return
  const { user, host } = session.server
  const values = await formDialog(
    t('keys.generate'),
    [
      { name: 'name', label: t('keys.name'), value: 'Cyberdog' },
      {
        name: 'type',
        label: t('keys.type'),
        type: 'select',
        value: 'ed25519',
        options: [
          ['ed25519', 'Ed25519'],
          ['rsa', 'RSA 4096'],
          ['mldsa44-ed25519', t('keys.type_pq')],
        ],
      },
      { name: 'comment', label: t('keys.comment'), value: `${user ?? ''}@${host ?? ''}` },
      { name: 'passphrase', type: 'password', label: t('keys.passphrase') },
    ],
    t('keys.generate'),
  )
  if (!values) return
  const options = { name: String(values.name), type: String(values.type), comment: String(values.comment) }
  await whileBusy(state, async () =>
    setLocalKeys(state, await api.invoke('keys:generate', { ...options, passphrase: String(values.passphrase) })),
  )
}

export async function importKey(session: ServerSession): Promise<void> {
  const state = keysOf(session)
  await whileBusy(state, async () => {
    const items = await api.invoke('keys:import')
    if (items) setLocalKeys(state, items)
  })
}

export async function installKey(session: ServerSession, key: LocalKey): Promise<void> {
  const state = keysOf(session)
  const target = `${session.server.user ?? ''}@${session.server.host ?? ''}`
  const message = t('keys.install_confirm', { name: key.name, target })
  if (state.busy || !(await confirmChoice(t('keys.install'), message, t('keys.install'), t('btn.cancel')))) return
  await whileBusy(state, async () => {
    const result = await api.invoke('keys:install', await connectionId(session.connection), key.id)
    toast(t(result.exists ? 'keys.exists' : 'keys.installed'))
  })
  await loadKeys(session)
}

export async function useKey(session: ServerSession, key: LocalKey): Promise<void> {
  const message = t('keys.use_confirm', { name: key.name, server: session.server.name })
  if (!(await confirmChoice(t('keys.use'), message, t('keys.use'), t('btn.cancel')))) return
  try {
    useServers().servers = await api.invoke('keys:use', session.server.id, key.id)
    toast(t('keys.used'))
  } catch (error) {
    toast(errorText(error), true)
  }
}

export const revealKey = (key: LocalKey): Promise<void> =>
  api.invoke('keys:reveal', key.id).catch((error: unknown) => toast(errorText(error), true))

export const copyText = (text = ''): Promise<void> =>
  navigator.clipboard.writeText(text).catch((error: unknown) => toast(errorText(error), true))

export function keyKind(key: LocalKey): string {
  let kind = 'keys.public_only'
  if (key.encrypted) kind = 'keys.encrypted'
  else if (key.hasPrivate) kind = 'keys.local'
  return `${key.type ?? ''} · ${t(kind)}`
}
