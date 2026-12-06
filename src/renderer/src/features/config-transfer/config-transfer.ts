// Export a chosen part of the configuration to a zip, and import one (native file dialogs stay in main).
import { t } from '../../i18n'
import { api } from '../../services/api'
import { openDialog } from '../../ui/dialogs/dialogs'
import { toast, toastError } from '../../ui/toast'
import { useQuickActions } from '../actions/actions-store'
import { useSavedPaths } from '../explorer/saved-paths-store'
import { useServers } from '../servers/servers-store'
import ExportDialog from './ExportDialog.vue'

export async function exportConfiguration(): Promise<void> {
  try {
    await openDialog(ExportDialog, { catalog: await api.invoke('config:catalog') })
  } catch (error) {
    toastError(error)
  }
}

export async function importConfiguration(): Promise<void> {
  try {
    const result = await api.invoke('config:import')
    if (!result) return
    const servers = useServers()
    servers.servers = result.servers
    servers.groups = result.groups
    useQuickActions().actions = result.actions
    useSavedPaths().paths = result.paths
    toast(t('config.imported', { ...result.added, skipped: result.skipped }), false, 8000)
  } catch (error) {
    toastError(error)
  }
}
