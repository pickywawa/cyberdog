// Creating, changing, deleting, importing and exporting quick actions. An action is for every server, or for one (the
// server of the tab it is created from); it may belong to a team.
import type { PublicServer, QuickAction } from '@shared/servers/types'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { confirmChoice } from '../../ui/dialogs/ask'
import { formDialog, type FormField, type SelectOption } from '../../ui/dialogs/form'
import { toast, toastError } from '../../ui/toast'
import { isShell } from '../servers/server-labels'
import { useServers } from '../servers/servers-store'
import { useAccount } from '../workspace/account-store'
import { useQuickActions } from './actions-store'

const scriptPlaceholder = (): string =>
  [
    t('qa.script_ph'),
    '',
    t('qa.download_hint'),
    'echo "cyberdog:download /var/backups/site.tar.gz"',
    'echo "cyberdog:notify Done"',
  ].join('\n')

/** every server, or only the server of the tab, or the one the action is already for */
function targetOptions(action: QuickAction | null, here: PublicServer | null): SelectOption[] {
  const own = action?.serverId ? useServers().servers.find(s => s.id === action.serverId) : undefined
  const servers = [here, own].filter(
    (server, index, all): server is PublicServer => !!server && all.indexOf(server) === index,
  )
  return [['', t('qa.all_servers')], ...servers.map(s => [s.id, t('qa.only_server', { name: s.name })] as const)]
}

function actionFields(action: QuickAction | null, here: PublicServer | null): FormField[] {
  const location = useAccount().locationField(action)
  const targets = targetOptions(action, here)
  return [
    ...(location ? [location] : []),
    ...(targets.length > 1
      ? [
          {
            name: 'serverId',
            label: t('qa.for'),
            type: 'select' as const,
            value: action?.serverId ?? '',
            options: targets,
          },
        ]
      : []),
    { name: 'name', label: t('qa.name'), value: action?.name, placeholder: t('qa.name_ph') },
    {
      name: 'script',
      label: t('qa.script'),
      type: 'textarea',
      rows: 18,
      value: action?.script,
      placeholder: scriptPlaceholder(),
    },
  ]
}

/** the form of an action (null: a new one); `server`: the server of the tab it is created from */
export async function editAction(action: QuickAction | null, server: PublicServer | null = null): Promise<void> {
  const here = server && isShell(server) ? server : null
  const values = await formDialog(
    t(action ? 'qa.edit_title' : 'qa.new_title'),
    actionFields(action, here),
    t(action ? 'btn.save' : 'btn.add_ok'),
    { wide: true, cls: 'action-card', expandable: true },
  )
  if (!values) return
  const draft = {
    id: action?.id,
    name: String(values.name ?? ''),
    script: String(values.script ?? ''),
    serverId: values.serverId ? String(values.serverId) : undefined,
    teamId: values.teamId ? String(values.teamId) : undefined,
  }
  await useQuickActions().save(draft).catch(toastError)
}

export async function deleteAction(action: QuickAction): Promise<void> {
  const message = t('qa.confirm_delete', { name: action.name })
  if (await confirmChoice(t('qa.delete'), message, t('qa.delete'), t('btn.cancel')))
    await useQuickActions().remove(action.id).catch(toastError)
}

export async function importActions(): Promise<void> {
  try {
    const result = await api.invoke('actions:importZip')
    if (!result) return
    useQuickActions().actions = result.actions
    toast(result.added ? t('t.actions_imported', { n: result.added }) : t('t.nothing_actions'))
  } catch (error) {
    toastError(error)
  }
}

export async function exportActions(): Promise<void> {
  try {
    const result = await api.invoke('actions:exportZip')
    if (result) toast(t('t.actions_exported', { n: result.count, path: result.path }), false, 6000)
  } catch (error) {
    toastError(error)
  }
}

/** a shared action is changed only by those allowed to change the team's servers */
export const canEdit = (action: QuickAction): boolean => !action.teamId || !!action.canEditServers
