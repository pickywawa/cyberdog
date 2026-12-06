// Folders saved for quick access; one without a server applies to every server. Shared ones follow their team.
import type { SavedPath } from '@shared/servers/types'
import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { formDialog, type FormField } from '../../ui/dialogs/form'
import { toastError } from '../../ui/toast'
import { useAccount } from '../workspace/account-store'

interface ServerOfPath {
  id: string
  teamId?: string
}

export const useSavedPaths = defineStore('saved-paths', () => {
  const paths = shallowRef<SavedPath[]>([])

  async function load(): Promise<void> {
    paths.value = await api.invoke('paths:list')
  }

  api.on('shared:changed', assets => {
    const shared = assets as { paths?: SavedPath[] }
    if (shared.paths) paths.value = shared.paths
  })

  /** the folders of this server, and those of every server */
  function pathsFor(server: ServerOfPath): { here: SavedPath[]; all: SavedPath[] } {
    const shown = paths.value.filter(path => useAccount().visibleWith(path, server))
    return {
      here: shown.filter(path => path.serverId === server.id),
      all: shown.filter(path => !path.serverId),
    }
  }

  function formFields(entry: SavedPath | null, server: ServerOfPath, folder: string, everywhere: boolean): FormField[] {
    const location = useAccount().locationField(entry, server.teamId ?? '')
    return [
      ...(location ? [location] : []),
      { name: 'name', label: t('paths.name'), value: entry?.name, placeholder: t('paths.name_ph') },
      { name: 'path', label: t('paths.path'), value: entry?.path ?? folder, placeholder: '/var/log/app' },
      {
        name: 'allServers',
        type: 'checkbox',
        requireScope: entry?.serverId ? (entry.teamId ?? '') : (server.teamId ?? ''),
        label: t('paths.share_all'),
        value: entry ? !entry.serverId : everywhere,
      },
    ]
  }

  /** a new folder (the one shown), or a saved one changed */
  async function edit(entry: SavedPath | null, server: ServerOfPath, folder = '', everywhere = false): Promise<void> {
    const values = await formDialog(
      t(entry ? 'paths.edit_title' : 'paths.new_title'),
      formFields(entry, server, folder, everywhere),
      t(entry ? 'btn.save' : 'btn.add_ok'),
    )
    if (!values) return
    const draft = {
      id: entry?.id,
      teamId: values.teamId === undefined ? undefined : String(values.teamId),
      name: String(values.name),
      path: String(values.path),
      serverId: values.allServers ? undefined : entry?.serverId || server.id,
    }
    paths.value = await api.invoke('paths:save', draft).catch(error => (toastError(error), paths.value))
  }

  async function remove(entry: SavedPath): Promise<void> {
    const name = entry.name || entry.path
    if (!(await confirmChoice(t('ctx.delete'), t('paths.confirm_delete', { name }), t('ctx.delete'), t('btn.cancel'))))
      return
    paths.value = await api.invoke('paths:delete', entry.id)
  }

  return { paths, load, pathsFor, edit, remove }
})
