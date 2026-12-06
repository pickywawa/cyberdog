// The tabs of the window: a server (explorer, terminal, panels), a terminal of this computer, What's new.
// Each feature opens its own kind of tab with its own state; this store only keeps their order and the active one.
import type { PublicServer } from '@shared/servers/types'
import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowReactive, type Component } from 'vue'

export type TabKind = 'files' | 'localterm' | 'whatsnew'

export interface AppTab {
  id: string
  kind: TabKind
  /** the title of the tab */
  name: string
  /** the tooltip of the tab */
  title?: string
  icon: string
  /** the server of a server tab */
  server?: PublicServer
  /** what the tab shows (its state goes in its props) */
  view: Component
  props: Record<string, unknown>
  /** false keeps the tab open (unsaved changes the user wants to keep) */
  beforeClose?: () => boolean | Promise<boolean>
  /** releases what the tab holds (connections, terminals, polling) */
  onClose?: () => void
}

export type NewTab = Omit<AppTab, 'id' | 'view'> & { id?: string; view: Component }

export const useTabs = defineStore('tabs', () => {
  const tabs = shallowReactive<AppTab[]>([])
  const activeId = ref<string>()
  const active = computed(() => tabs.find(tab => tab.id === activeId.value))
  /** called after the list of tabs changes (the session to restore at next launch) */
  const listeners = new Set<() => void>()

  const changed = (): void => listeners.forEach(listener => listener())

  function add(tab: NewTab): AppTab {
    const added: AppTab = { ...tab, id: tab.id ?? crypto.randomUUID(), view: markRaw(tab.view) }
    tabs.push(added)
    activeId.value = added.id
    changed()
    return added
  }

  function activate(id: string | undefined): void {
    activeId.value = id
  }

  async function close(id: string): Promise<void> {
    const index = tabs.findIndex(tab => tab.id === id)
    const tab = tabs[index]
    if (!tab || (tab.beforeClose && !(await tab.beforeClose()))) return
    tab.onClose?.()
    tabs.splice(index, 1)
    if (activeId.value === id) activeId.value = tabs[Math.min(index, tabs.length - 1)]?.id
    changed()
  }

  const onChange = (listener: () => void): void => void listeners.add(listener)

  return { tabs, activeId, active, add, activate, close, changed, onChange }
})
