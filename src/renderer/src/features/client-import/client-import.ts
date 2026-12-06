// Import from other clients found on this computer (FileZilla, WinSCP, PuTTY, Termius…): the cards of the welcome
// screen, the entries of the Import menu, and the preview shown before importing.
import type { Group, PublicServer } from '@shared/servers/types'
import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { openDialog } from '../../ui/dialogs/dialogs'
import type { MenuEntry } from '../../ui/menu/menu'
import { toast, toastError } from '../../ui/toast'
import ImportPreviewDialog from './ImportPreviewDialog.vue'

export interface ImportSourceView {
  id: string
  label: string
  /** found by itself on this computer (a card on the welcome screen) */
  auto?: boolean
  /** imported from a file the user picks */
  pick?: boolean
  installed?: boolean
  unsupported?: string
  error?: string
  deferred?: boolean
  locked?: boolean
  total?: number
  fresh?: number
}

export interface ImportItem {
  i: number
  name: string
  type: string
  host: string
  port?: number
  user?: string
  group?: string
  status: 'new' | 'existing'
  existingName?: string
  via?: string[]
  keyDropped?: boolean
  pw?: 'ok' | 'none' | 'external' | 'locked' | 'legacy' | 'master' | 'wrong'
}

export interface ImportPreview {
  id: string
  label: string
  file: string
  token: string
  items: ImportItem[]
  locked?: string | boolean
  master?: boolean
}

export interface ImportResult {
  servers: PublicServer[]
  groups: Group[]
  added: number
  updated: number
  passwords: number
  bastions?: number
  failed: Array<{ name: string; error: string }>
}

export function importCardText(source: ImportSourceView): string {
  if (source.error) return source.error
  if (source.deferred) return t('imp.card_deferred')
  if (source.locked) return t('imp.card_locked')
  if (!source.total) return t('imp.card_empty')
  return source.fresh ? t('imp.card_fresh', { n: source.fresh }) : t('imp.card_done')
}

/** the number of new servers of a source, or a lock while it needs its master password */
function menuHint(source: ImportSourceView): string {
  if (source.locked) return '🔒'
  return source.total ? String(source.fresh) : ''
}

export const useClientImport = defineStore('client-import', () => {
  const sources = shallowRef<ImportSourceView[]>([])

  async function scan(): Promise<void> {
    sources.value = (await api.invoke('import:sources').catch(() => [])) as ImportSourceView[]
  }

  async function preview(id: string, options: Record<string, unknown> = {}): Promise<void> {
    let result: ImportPreview
    try {
      result = (await api.invoke('import:preview', id, options)) as unknown as ImportPreview
    } catch (error) {
      toastError(error)
      return
    }
    if (!result) return
    const next = await openDialog<{ unlock: string }>(ImportPreviewDialog, { preview: result })
    if (next?.unlock) await preview(id, { token: result.token, master: next.unlock })
    else await scan()
  }

  function menuItems(): MenuEntry[] {
    const auto = sources.value.filter(s => s.auto)
    const files = sources.value.filter(s => s.pick)
    const unsupported = sources.value.filter(s => s.unsupported && s.installed)
    return [
      ...auto.map(s => ({
        label: t('imp.card_t', { app: s.label }),
        icon: 'download',
        hint: menuHint(s),
        run: () => void preview(s.id),
      })),
      '-',
      {
        label: t('imp.menu_file'),
        icon: 'file',
        children: () =>
          files.map(s => ({ label: s.label + '…', icon: 'file', run: () => void preview(s.id, { pick: true }) })),
      },
      ...unsupported.map(s => ({
        label: `${s.label} — ${t('imp.unsupported')}`,
        icon: 'info',
        run: () => toast(t('imp.unsupported_' + s.unsupported), true, 8000),
      })),
    ]
  }

  return { sources, scan, preview, menuItems }
})
