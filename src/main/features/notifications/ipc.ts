// System notifications: a long task (transfers, a quick action, a synchronization, a terminal command) ended while
// Cyberdog was in the background. The window says what ended; nothing is shown while the window has the focus, and a
// click on the notification brings the window back.
import { Notification } from 'electron'
import type { AppContext } from '../../core/app-context'
import { listen } from '../../core/ipc'

const MAX_TEXT = 300

const text = (value: unknown): string => String(value ?? '').slice(0, MAX_TEXT)

export function registerNotifications(ctx: AppContext): void {
  listen('app:notify', (_event, title, body) => {
    const window = ctx.window.current
    if (!Notification.isSupported() || (window?.isFocused() && window.isVisible())) return
    const notification = new Notification({ title: text(title), body: text(body) })
    notification.on('click', () => {
      const current = ctx.window.current
      if (!current) return
      if (current.isMinimized()) current.restore()
      current.show()
      current.focus()
    })
    notification.show()
  })
}
