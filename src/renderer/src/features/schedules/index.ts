// The scheduled tasks of an SSH server: crontabs, periodic scripts and systemd timers.
import { addServerView } from '../server-views'
import { isShell } from '../servers/server-labels'
import SchedulesPanel from './SchedulesPanel.vue'

export function registerSchedules(): void {
  addServerView({
    key: 'schedules',
    icon: 'clock',
    title: 'cron.title',
    shown: session => isShell(session.server),
    panel: SchedulesPanel,
  })
}
