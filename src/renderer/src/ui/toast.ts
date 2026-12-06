// The message at the bottom of the window: information or error, with an optional button.
import { reactive } from 'vue'
import { errorText } from './errors'

export interface ToastAction {
  label: string
  run(): void
}

export const toastState = reactive({
  visible: false,
  message: '',
  error: false,
  action: undefined as ToastAction | undefined,
})

let timer: ReturnType<typeof setTimeout> | undefined

export function toast(message: string, error = false, ms = 3500, action?: ToastAction): void {
  Object.assign(toastState, { visible: true, message, error, action })
  clearTimeout(timer)
  timer = setTimeout(hideToast, ms)
}

export function hideToast(): void {
  toastState.visible = false
}

/** The error, translated when it is a known one. */
export const toastError = (error: unknown): void => toast(errorText(error), true)
