// Dialogs: a stack, the last one shown. A dialog is a component that emits `close` with its answer;
// openDialog resolves with that answer, or null when the user dismisses it (Escape, click outside).
import { markRaw, shallowReactive, type Component } from 'vue'

export interface DialogOptions {
  /** shown over the previous dialog instead of replacing it (a question asked from a dialog) */
  overlay?: boolean
  /** false while the dialog must stay open (an operation in progress) */
  canClose?: () => boolean
}

export interface OpenDialog {
  id: number
  component: Component
  props: Record<string, unknown>
  options: DialogOptions
  focus: Element | null
  settle(answer: unknown): void
}

export const dialogStack = shallowReactive<OpenDialog[]>([])

let nextId = 1

export function openDialog<T>(
  component: Component,
  props: Record<string, unknown> = {},
  options: DialogOptions = {},
): Promise<T | null> {
  return new Promise(resolve => {
    dialogStack.push({
      id: nextId++,
      component: markRaw(component),
      props,
      options,
      focus: document.activeElement,
      settle: answer => resolve(answer as T | null),
    })
  })
}

/** Closes the dialog with its answer (null: dismissed); focus goes back to where it was. */
export function closeDialog(dialog: OpenDialog, answer: unknown = null, force = false): void {
  if (!force && answer === null && dialog.options.canClose?.() === false) return
  const index = dialogStack.indexOf(dialog)
  if (index < 0) return
  dialogStack.splice(index, 1)
  if (dialog.focus instanceof HTMLElement) dialog.focus.focus()
  dialog.settle(answer)
}

export const topDialog = (): OpenDialog | undefined => dialogStack.at(-1)
