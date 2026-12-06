// "What's new" in a tab: opened by itself on the first launch of a newer version, and from the version beside the
// logo. Not in the Mac App Store edition (the App Store shows its own release notes).
import type { Changelog } from '@shared/settings/types'
import { t } from '../../i18n'
import { versionAction } from '../../layout/brand'
import { api } from '../../services/api'
import { onStarted } from '../../startup'
import { toastError } from '../../ui/toast'
import { useTabs } from '../tabs/tabs-store'
import WhatsNewTab from './WhatsNewTab.vue'

export async function openWhatsNew(changelog?: Changelog): Promise<void> {
  const tabs = useTabs()
  const open = tabs.tabs.find(tab => tab.kind === 'whatsnew')
  if (open) return tabs.activate(open.id)
  let notes = changelog
  try {
    notes ??= await api.invoke('app:changelog')
  } catch (error) {
    return toastError(error)
  }
  if (!notes.entries.length) return
  tabs.add({
    kind: 'whatsnew',
    name: t('whatsnew.title'),
    icon: 'sparkles',
    view: WhatsNewTab,
    props: { changelog: notes },
  })
}

/** after the restored tabs, so that it ends up in front */
async function checkWhatsNew(): Promise<void> {
  const changelog = await api.invoke('app:changelog').catch(() => null)
  if (!changelog?.entries.length) return
  versionAction.value = { title: 'whatsnew.title', run: () => void openWhatsNew() }
  if (changelog.show) await openWhatsNew(changelog)
}

export function registerWhatsNew(): void {
  onStarted(checkWhatsNew)
}
