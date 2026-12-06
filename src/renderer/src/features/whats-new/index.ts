// "What's new" in a tab: opened by itself on the first launch of a newer version, and from the version beside the
// logo. The Mac App Store edition has no release notes: nothing is shown there.
import type { Changelog } from '@shared/settings/types'
import { ref } from 'vue'
import { t } from '../../i18n'
import { api } from '../../services/api'
import { onStarted } from '../../startup'
import { toastError } from '../../ui/toast'
import { useTabs } from '../tabs/tabs-store'
import WhatsNewTab from './WhatsNewTab.vue'

/** release notes exist in this edition: the version label opens them */
export const hasReleaseNotes = ref(false)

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
  hasReleaseNotes.value = true
  if (changelog.show) await openWhatsNew(changelog)
}

export function registerWhatsNew(): void {
  onStarted(checkWhatsNew)
}
