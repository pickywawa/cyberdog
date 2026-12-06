// What the user does with a server or a group from the sidebar: the context menus and their dialogs.
import type { Group, PublicServer } from '@shared/servers/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { formDialog } from '../../ui/dialogs/form'
import type { MenuEntry } from '../../ui/menu/menu'
import { toastError } from '../../ui/toast'
import { useAccount } from '../workspace/account-store'
import { isShell } from './server-labels'
import { serverHooks } from './server-hooks'
import { useServers } from './servers-store'

const confirmDelete = (message: string): Promise<boolean> =>
  confirmChoice(t('srv.delete'), message, t('ctx.delete'), t('btn.cancel'))

/** Can the user edit, move and delete the server (not a vault server, nor a team server without the right)? */
export const canManage = (server: PublicServer): boolean =>
  !server.vaultId && (!server.teamId || !!server.canEditServers)

export async function groupForm(group?: Group): Promise<void> {
  const location = useAccount().locationField(group)
  const values = await formDialog(
    t(group ? 'grp.rename' : 'grp.new'),
    [...(location ? [location] : []), { name: 'name', label: t('grp.name'), value: group?.name }],
    t(group ? 'btn.save' : 'btn.create'),
  )
  if (!values) return
  const draft = { id: group?.id, name: String(values.name), teamId: values.teamId as string | undefined }
  await useServers().saveGroup(draft).catch(toastError)
}

async function deleteGroup(group: Group): Promise<void> {
  if (!(await confirmDelete(t('grp.confirm_delete', { name: group.name })))) return
  await useServers().removeGroup(group).catch(toastError)
}

async function deleteServer(server: PublicServer): Promise<void> {
  if (!(await confirmDelete(t('srv.confirm_delete', { name: server.name })))) return
  await useServers().remove(server.id).catch(toastError)
}

async function unpinVaultServer(server: PublicServer): Promise<void> {
  if (!(await confirmDelete(t('vault.confirm_unpin')))) return
  useServers().servers = (await api.invoke('vaults:unpin', server.id)) as unknown as PublicServer[]
}

function groupSubmenu(server: PublicServer): MenuEntry[] {
  const servers = useServers()
  const current = servers.groupOf(server)
  return [
    { label: t('f.group_none'), checked: !current, run: () => void servers.moveToGroup(server, '') },
    ...servers.groupsBeside(server).map(group => ({
      label: group.name,
      checked: server.group === group.id,
      run: () => void servers.moveToGroup(server, group.id),
    })),
  ]
}

function editEntries(server: PublicServer): MenuEntry[] {
  if (server.vaultId)
    return [
      { label: t('vault.edit_server'), icon: 'pencil', run: () => serverHooks.editVaultServer(server) },
      { label: t('vault.unpin'), icon: 'trash', run: () => void unpinVaultServer(server) },
    ]
  const managed = canManage(server)
  return [
    ...(managed ? [{ label: t('srv.edit'), icon: 'pencil', run: () => void serverHooks.edit(server) }] : []),
    ...(server.teamId ? [{ label: t('history.title'), icon: 'server', run: () => serverHooks.history(server) }] : []),
    {
      label: t('srv.duplicate'),
      icon: 'copy',
      run: () => void serverHooks.edit(server, { duplicate: true }),
    },
    ...(managed ? [{ label: t('srv.delete'), icon: 'trash', danger: true, run: () => void deleteServer(server) }] : []),
  ]
}

export function serverMenu(server: PublicServer): MenuEntry[] {
  const servers = useServers()
  const local = !server.teamId && !server.vaultId
  const shell: MenuEntry[] = isShell(server)
    ? [
        { label: t('srv.terminal'), icon: 'terminal', run: () => serverHooks.open(server, { terminal: true }) },
        { label: t('qa.menu'), icon: 'zap', children: () => serverHooks.quickActions(server) },
      ]
    : []
  const movable = canManage(server) && servers.groupsBeside(server).length > 0
  return [
    { label: t('srv.open'), icon: 'folder', run: () => serverHooks.open(server) },
    ...shell,
    '-',
    ...(local
      ? [
          {
            label: t(server.favorite ? 'fav.remove' : 'fav.add'),
            icon: 'star',
            run: () => void servers.setFavorite(server, !server.favorite),
          },
        ]
      : []),
    ...(movable ? [{ label: t('f.group'), icon: 'folder', children: () => groupSubmenu(server) }] : []),
    '-',
    ...editEntries(server),
  ]
}

export function groupMenu(group: Group): MenuEntry[] {
  const servers = useServers()
  const editable = !group.teamId || !!group.canEditServers
  return [
    {
      label: t(group.favorite ? 'fav.remove' : 'fav.add'),
      icon: 'star',
      run: () => void servers.setGroupFavorite(group, !group.favorite),
    },
    ...(editable
      ? [
          { label: t('grp.rename'), icon: 'pencil', run: () => void groupForm(group) },
          { label: t('grp.delete'), icon: 'trash', danger: true, run: () => void deleteGroup(group) },
        ]
      : []),
  ]
}
