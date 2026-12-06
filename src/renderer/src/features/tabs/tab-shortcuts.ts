// The keyboard for tabs: next / previous (Ctrl+Tab), Mod+1…9 (9: the last one), Mod+W closes the tab.
import { onShortcut } from '../shortcuts/keyboard'
import { useTabs } from './tabs-store'

export function installTabShortcuts(): void {
  onShortcut(['nextTab', 'prevTab'], hit => {
    const tabs = useTabs()
    if (tabs.tabs.length < 2) return
    const index = tabs.tabs.findIndex(tab => tab.id === tabs.activeId)
    const step = hit.action === 'nextTab' ? 1 : -1
    tabs.activate(tabs.tabs[(index + step + tabs.tabs.length) % tabs.tabs.length]?.id)
  })
  onShortcut(['tab'], hit => {
    const tabs = useTabs()
    const target = hit.n === 9 ? tabs.tabs.at(-1) : tabs.tabs[(hit.n ?? 1) - 1]
    if (target) tabs.activate(target.id)
  })
  onShortcut(['closeTab'], () => {
    const id = useTabs().activeId
    if (id) void useTabs().close(id)
  })
}
