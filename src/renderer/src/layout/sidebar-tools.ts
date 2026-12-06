// The buttons of the sidebar's footer that belong to features (local terminal, keyboard shortcuts).
import { shallowReactive } from 'vue'

export interface SidebarTool {
  icon: string
  /** the i18n key of its tooltip */
  title: string
  shown(): boolean
  run(): void
}

export const sidebarTools = shallowReactive<SidebarTool[]>([])

export function addSidebarTool(tool: SidebarTool): void {
  sidebarTools.push(tool)
}
