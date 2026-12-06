// The brand at the top of the sidebar: the version of the application, what a click on it opens (the release
// notes), and the badges beside it that belong to features (the update badge).
import { markRaw, ref, shallowReactive, shallowRef, type Component } from 'vue'
import { api } from '../services/api'

export const appVersion = ref('')

export interface VersionAction {
  /** the i18n key of its tooltip */
  title: string
  run(): void
}

export const versionAction = shallowRef<VersionAction | null>(null)

export const brandBadges = shallowReactive<Component[]>([])

export function addBrandBadge(badge: Component): void {
  brandBadges.push(markRaw(badge))
}

export async function loadAppVersion(): Promise<void> {
  appVersion.value = await api.invoke('app:version')
}
