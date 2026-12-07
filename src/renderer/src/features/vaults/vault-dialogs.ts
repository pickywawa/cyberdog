// The dialogs of the vaults: add or edit a connector, unlock it, map the fields of its entries, and pin an entry
// as a server of the sidebar (or edit the server pinned).
import type { PublicServer } from '@shared/servers/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { openDialog } from '../../ui/dialogs/dialogs'
import { formDialog } from '../../ui/dialogs/form'
import type { MenuEntry } from '../../ui/menu/menu'
import { toast, toastError } from '../../ui/toast'
import { useServers } from '../servers/servers-store'
import { connectorFields, mappingFields, unlockLabel, type VaultConnector, type VaultItem } from './vault-form'
import type { VaultProvider } from './vault-providers'
import VaultProviderPicker from './VaultProviderPicker.vue'

export const listConnectors = async (): Promise<VaultConnector[]> =>
  // the main process only keeps connectors of the providers the interface offers
  (await api.invoke('vaults:list')) as VaultConnector[]

/** Adds a connector (its provider chosen first) or edits one; true once saved. */
export async function connectorForm(existing: VaultConnector | null = null): Promise<boolean> {
  const provider = existing?.provider ?? (await openDialog<VaultProvider>(VaultProviderPicker))
  if (!provider) return false
  const values = await formDialog(
    t(existing ? 'vault.edit' : 'vault.add'),
    connectorFields(provider, existing, t),
    t('btn.save'),
  )
  if (!values) return false
  await api.invoke('vaults:save', { ...values, provider, id: existing?.id, mapping: existing?.mapping })
  return true
}

/** Unlocks the vault, with its token when the provider needs one; false when the user gives up. */
export async function unlockConnector(connector: VaultConnector): Promise<boolean> {
  const label = unlockLabel(connector.provider)
  let token = ''
  if (label) {
    const placeholder = connector.hasSavedToken ? t('vault.keep_token') : ''
    const values = await formDialog(
      t('vault.unlock'),
      [{ name: 'token', label: t(label), type: 'password', placeholder }],
      t('vault.unlock'),
    )
    if (!values) return false
    token = String(values.token)
  }
  await api.invoke('vaults:unlock', connector.id, token)
  return true
}

/** Which fields of the entries give the host, the user, the port and the secrets; true once saved. */
export async function mappingForm(connector: VaultConnector): Promise<boolean> {
  const values = await formDialog(t('vault.mapping'), mappingFields(connector, t), t('btn.save'))
  if (!values) return false
  await api.invoke('vaults:save', { ...connector, rememberToken: connector.hasSavedToken, mapping: values })
  return true
}

interface PinPreview {
  host?: string
  port?: number
  user?: string
}

/** Pins an entry of the vault as a server (or edits the server pinned): its name and address, read from the vault. */
export async function pinForm(connector: VaultConnector, item: VaultItem, pin?: PublicServer): Promise<void> {
  try {
    const preview: PinPreview = pin ?? ((await api.invoke('vaults:preview', connector.id, item.id)) as PinPreview)
    const values = await formDialog(
      t(pin ? 'vault.edit_server' : 'vault.add_server'),
      [
        { name: 'name', label: t('f.name'), value: pin?.name || item.name },
        { name: 'host', label: t('f.host'), value: preview.host },
        { name: 'port', label: t('f.port'), value: preview.port || 22 },
        { name: 'user', label: t('f.user'), value: preview.user },
      ],
      t('btn.save'),
    )
    if (!values) return
    const payload = { ...values, id: pin?.id, vaultId: connector.id, itemId: item.id }
    useServers().servers = await api.invoke('vaults:pin', payload)
    toast(t('vault.pinned'))
  } catch (error) {
    toastError(error)
  }
}

/** the pencil of a server pinned from a vault */
export async function editVaultServer(server: PublicServer): Promise<void> {
  try {
    const connector = (await listConnectors()).find(item => item.id === server.vaultId)
    if (connector) await pinForm(connector, { id: server.itemId ?? '', name: server.name }, server)
  } catch (error) {
    toastError(error)
  }
}

async function unpinVaultServer(server: PublicServer): Promise<void> {
  if (!(await confirmChoice(t('srv.delete'), t('vault.confirm_unpin'), t('ctx.delete'), t('btn.cancel')))) return
  useServers().servers = await api.invoke('vaults:unpin', server.id)
}

/** the menu of a server pinned from a vault: edit it, or unpin it */
export const vaultEntries = (server: PublicServer): MenuEntry[] => [
  { label: t('vault.edit_server'), icon: 'pencil', run: () => void editVaultServer(server) },
  { label: t('vault.unpin'), icon: 'trash', run: () => void unpinVaultServer(server) },
]
