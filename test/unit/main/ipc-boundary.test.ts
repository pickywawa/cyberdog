// The IPC channels that turn what the window sends into commands on a server: a name that does not match what the
// channel expects is refused before anything runs, and an accepted value reaches the program as one literal argument.
// The commands run in a real /bin/sh against stub programs (ipc-harness.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HOSTILE, contextFor, fakeServer, invoke, itRunsCommands, send, type Server } from './ipc-harness'

vi.mock('electron', async () => (await import('./ipc-harness')).electronMock)

const { registerHealth } = await import('../../../src/main/features/health/ipc')
const { registerSchedules } = await import('../../../src/main/features/schedules/ipc')
const { registerKube } = await import('../../../src/main/features/kube/ipc')
const { registerLogs } = await import('../../../src/main/features/logs/ipc')
const { registerDatabases } = await import('../../../src/main/features/databases/ipc')
const { registerTerminals } = await import('../../../src/main/features/terminal/ipc')

let server: Server
let ctx: ReturnType<typeof contextFor>

beforeEach(() => {
  server = fakeServer()
  ctx = contextFor(server)
  for (const register of [registerHealth, registerSchedules, registerKube, registerLogs, registerDatabases])
    register(ctx)
})

const programs = () => server.calls().filter(call => call.program !== 'sudo')
const nothingRan = () => expect(server.commands).toEqual([])

describe('svc:action (systemd services)', () => {
  it.each(HOSTILE)('refuses the unit %j without running anything', async unit => {
    await expect(invoke('svc:action', 'c1', unit, 'restart')).rejects.toThrow('invalid')
    nothingRan()
  })

  it.each(['mask', 'restart; echo PWNED', 'daemon-reload', ''])('refuses the action %j', async action => {
    await expect(invoke('svc:action', 'c1', 'nginx.service', action)).rejects.toThrow('invalid')
    nothingRan()
  })

  itRunsCommands('runs systemctl through sudo with the unit as one argument', async () => {
    await invoke('svc:action', 'c1', 'getty@tty1.service', 'restart')
    expect(server.calls()).toEqual([
      { program: 'sudo', args: ['-n', 'systemctl', 'restart', 'getty@tty1.service'] },
      { program: 'systemctl', args: ['restart', 'getty@tty1.service'] },
    ])
  })

  itRunsCommands('reports the end of the output when systemctl fails', async () => {
    server.answer('systemctl', 'Failed to restart nginx.service: Unit not found.\n', 5)
    await expect(invoke('svc:action', 'c1', 'nginx.service', 'restart')).rejects.toThrow(/Unit not found/)
  })

  it('answers "connection lost" for a connection that is gone', async () => {
    await expect(invoke('svc:action', 'gone', 'nginx.service', 'restart')).rejects.toThrow('err.lost')
  })
})

describe('pkg:upgrade (system updates)', () => {
  it.each(['pacman', 'apt; echo PWNED', ''])('refuses the package manager %j without running anything', async name => {
    await expect(invoke('pkg:upgrade', 'c1', name)).rejects.toThrow('invalid')
    nothingRan()
  })

  itRunsCommands('runs the upgrade of the manager as root', async () => {
    await invoke('pkg:upgrade', 'c1', 'dnf')
    expect(server.calls()).toEqual([
      { program: 'sudo', args: ['-n', 'sh', '-c', 'dnf -y upgrade'] },
      { program: 'dnf', args: ['-y', 'upgrade'] },
    ])
  })
})

describe('sched:timer (systemd timers)', () => {
  it.each([...HOSTILE, 'backup.service.timer; echo PWNED'])('refuses the unit %j', async unit => {
    await expect(invoke('sched:timer', 'c1', unit, 'enable')).rejects.toThrow('invalid')
    nothingRan()
  })

  it('only starts a .service and only enables or disables a .timer', async () => {
    await expect(invoke('sched:timer', 'c1', 'backup.timer', 'start')).rejects.toThrow('invalid')
    await expect(invoke('sched:timer', 'c1', 'backup.service', 'enable')).rejects.toThrow('invalid')
    await expect(invoke('sched:timer', 'c1', 'backup.timer', 'mask')).rejects.toThrow('invalid')
    await expect(invoke('sched:timer', 'c1', 42, 'enable')).rejects.toThrow('invalid')
    nothingRan()
  })

  itRunsCommands('runs the accepted actions', async () => {
    await invoke('sched:timer', 'c1', 'backup.service', 'start')
    await invoke('sched:timer', 'c1', 'backup.timer', 'disable')
    expect(programs()).toEqual([
      { program: 'systemctl', args: ['start', '--no-block', 'backup.service'] },
      { program: 'systemctl', args: ['disable', '--now', 'backup.timer'] },
    ])
  })
})

describe('sched:run', () => {
  const SNAPSHOT =
    '@@NOW\n1795435200 +0000\nbob\n@@CRON\n*/5 * * * * echo ok\n@@CRONRC 0\n@@PERIODIC\n@@CRONSVC\n@@TIMERS\n'

  itRunsCommands(
    'runs a task only as the latest snapshot holds it, whatever the window says its command is',
    async () => {
      server.reply('sh -s', SNAPSHOT)
      const { entries } = (await invoke('sched:list', 'c1')) as { entries: Array<{ id: string; raw: string }> }
      const entry = entries[0]!
      await expect(invoke('sched:run', 'c1', { ...entry, raw: '* * * * * echo PWNED' })).rejects.toThrow('cron.changed')
      await expect(invoke('sched:run', 'c1', { source: 'periodic', id: '/etc/cron.daily/x' })).rejects.toThrow(
        'cron.changed',
      )
      expect(server.commands.filter(command => command !== 'sh -s')).toEqual([])
      const run = (await invoke('sched:run', 'c1', { source: 'crontab', id: entry.id, raw: entry.raw })) as {
        out: string
      }
      expect(run.out).toContain('ok')
      expect(server.commands.at(-1)).toMatch(/^sh -c '/)
    },
  )
})

describe('kube:* (kubectl)', () => {
  const pod = { type: 'pod', name: 'web-1', namespace: 'default', action: 'delete' }

  it.each(HOSTILE)('refuses the name %j', async name => {
    await expect(invoke('kube:action', 'c1', { ...pod, name })).rejects.toThrow('invalid name')
    await expect(invoke('kube:text', 'c1', { ...pod, name, format: 'yaml' })).rejects.toThrow('invalid name')
    expect(programs().filter(call => call.program === 'kubectl')).toEqual([])
  })

  it('refuses the actions a kind does not have', async () => {
    await expect(invoke('kube:action', 'c1', { ...pod, action: 'scale' })).rejects.toThrow('invalid action')
    await expect(invoke('kube:action', 'c1', { ...pod, type: 'node', action: 'delete' })).rejects.toThrow(
      'invalid action',
    )
    await expect(invoke('kube:action', 'c1', { ...pod, type: 'secret' })).rejects.toThrow('invalid type')
  })

  itRunsCommands('passes a context name with spaces and quotes as one argument', async () => {
    const context = "prod cluster's $(echo PWNED)"
    await invoke('kube:action', 'c1', { ...pod, context })
    expect(programs().at(-1)).toEqual({
      program: 'kubectl',
      args: ['delete', 'pod', 'web-1', '--wait=false', '--context', context, '-n', 'default'],
    })
  })

  it('refuses a context that would read as an option', async () => {
    await expect(invoke('kube:action', 'c1', { ...pod, context: '--kubeconfig=/tmp/x' })).rejects.toThrow(
      'invalid context',
    )
  })

  itRunsCommands('keeps only valid namespace names from the output', async () => {
    server.answer('kubectl', 'default kube-system Bad_Name $(x)\n')
    expect(await invoke('kube:namespaces', 'c1', {})).toEqual(['default', 'kube-system'])
  })
})

describe('log:start', () => {
  const start = (spec: object) => invoke('log:start', 'c1', spec)

  it.each([
    [{ kind: 'journal', unit: 'nginx; echo PWNED' }, 'invalid unit'],
    [{ kind: 'journal', pid: -1 }, 'invalid pid'],
    [{ kind: 'journal', pid: 1.5 }, 'invalid pid'],
    [{ kind: 'file', path: 'relative/log' }, 'invalid path'],
    [{ kind: 'file', path: 42 }, 'invalid path'],
    [{ kind: 'docker', id: '$(echo PWNED)' }, 'invalid id'],
    [{ kind: 'shell', path: '/x' }, 'invalid source'],
  ])('refuses %j', async (spec, message) => {
    await expect(start(spec)).rejects.toThrow(message)
    nothingRan()
  })

  itRunsCommands('follows a file whose name holds quotes and spaces, with sudo when asked', async () => {
    const file = "/var/log/it's a log $(echo PWNED).log"
    const id = await start({ kind: 'file', path: file, sudo: true })
    expect(typeof id).toBe('string')
    await vi.waitFor(() => expect(programs()).toEqual([{ program: 'tail', args: ['-n', '300', '-F', file] }]))
    await invoke('log:stop', id)
  })

  itRunsCommands('follows the journal of a unit', async () => {
    const id = await start({ kind: 'journal', unit: 'nginx.service', pid: 42 })
    await vi.waitFor(() =>
      expect(programs()).toEqual([
        {
          program: 'journalctl',
          args: ['-f', '-n', '300', '-o', 'json', '--no-pager', '-u', 'nginx.service', '_PID=42'],
        },
      ]),
    )
    await invoke('log:stop', id)
  })
})

describe('db:* (database panel)', () => {
  const instance = { id: 'pg', engine: 'postgres', source: 'local' }
  beforeEach(() => {
    server.connection.dbInstances = new Map([['pg', instance]]) as never
  })

  it('refuses an instance the discovery did not find', async () => {
    await expect(invoke('db:run', 'c1', 'other', 'select 1')).rejects.toThrow('db.err.gone')
  })

  it('refuses an operation that is not a view', async () => {
    await expect(invoke('db:op', 'c1', 'pg', 'constructor')).rejects.toThrow('invalid operation')
    await expect(invoke('db:op', 'c1', 'pg', 'drop')).rejects.toThrow('invalid operation')
    nothingRan()
  })

  it('refuses a script that is not text or is too long', async () => {
    await expect(invoke('db:run', 'c1', 'pg', { sql: 'select 1' })).rejects.toThrow('invalid script')
    await expect(invoke('db:run', 'c1', 'pg', 'x'.repeat(1e6 + 1))).rejects.toThrow('invalid script')
    nothingRan()
  })

  it.each(['DROP TABLE users', 'select 1; delete from users', 'UPDATE t SET a = 1', 'copy t to program $$rm$$'])(
    'refuses %j while the editor is read-only',
    async sql => {
      await expect(invoke('db:run', 'c1', 'pg', sql)).rejects.toThrow('db.err.readonly')
      nothingRan()
    },
  )

  it('refuses a backup without a database name', async () => {
    await expect(invoke('db:backup', 'c1', 'pg', '')).rejects.toThrow('invalid database')
    await expect(invoke('db:backup', 'c1', 'pg', ['x'])).rejects.toThrow('invalid database')
    nothingRan()
  })
})

describe('term:* (terminals)', () => {
  it('ignores a resize to an empty size and writes to a closed terminal', () => {
    const stream = { write: vi.fn(), setWindow: vi.fn(), on: vi.fn() }
    server.connection.stream = stream
    registerTerminals({ ...ctx, servers: {}, ssh: {}, extension: {} } as never)
    send('term:resize', 'c1', 0, 24)
    send('term:resize', 'c1', 80, -1)
    send('term:resize', 'gone', 80, 24)
    send('term:write', 'gone', 'ls\n')
    expect(stream.setWindow).not.toHaveBeenCalled()
    send('term:resize', 'c1', 120, 40)
    send('term:write', 'c1', 'ls\n')
    expect(stream.setWindow).toHaveBeenCalledWith(40, 120, 0, 0)
    expect(stream.write).toHaveBeenCalledWith('ls\n')
  })
})
