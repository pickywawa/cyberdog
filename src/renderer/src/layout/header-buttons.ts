// The buttons at the right of the tab strip that belong to features (the account button).
import { markRaw, shallowReactive, type Component } from 'vue'

export const headerButtons = shallowReactive<Component[]>([])

export function addHeaderButton(button: Component): void {
  headerButtons.push(markRaw(button))
}
