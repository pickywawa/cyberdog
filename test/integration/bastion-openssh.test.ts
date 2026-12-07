// Routes through real OpenSSH daemons: a forwarding-only bastion and a target, on loopback ports, with temporary
// keys and configuration only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import cp, { type ChildProcess } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net, { type AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { Client, utils, type SFTPWrapper } from 'ssh2'
import { createRoutes } from '../../src/main/features/workspace/bastions/routes'

const SSHD = fs.existsSync('/usr/sbin/sshd') ? '/usr/sbin/sshd' : process.env.CYBERDOG_TEST_SSHD
const SFTP_SERVER = ['/usr/libexec/sftp-server', '/usr/lib/openssh/sftp-server', '/usr/lib/ssh/sftp-server'].find(
  fs.existsSync,
)
const available = process.platform !== 'win32' && !!SSHD && !!SFTP_SERVER

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-bastion-openssh-'))
const daemons: ChildProcess[] = []
const user = os.userInfo().username
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (s: string) => Buffer.from(s).map(x => x ^ 93),
  decryptString: (b: Buffer) => Buffer.from(b).map(x => x ^ 93).toString(),
}

function freePort(): Promise<number> {
  return new Promise(resolve => {
    const server = net.createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      server.close(() => resolve(port))
    })
  })
}

const accepts = (port: number) =>
  new Promise<boolean>(resolve => {
    const socket = net.connect(port, '127.0.0.1')
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })

async function startDaemon(config: string, port: number): Promise<ChildProcess> {
  const child = cp.spawn(SSHD as string, ['-D', '-e', '-f', config], { stdio: ['ignore', 'ignore', 'pipe'] })
  let log = ''
  child.stderr?.on('data', data => (log += data))
  child.on('error', () => {})
  daemons.push(child)
  for (let tries = 0; tries < 40; tries++) {
    if (child.exitCode !== null) throw new Error('OpenSSH daemon failed: ' + log)
    if (await accepts(port)) return child
    await pause(50)
  }
  throw new Error('OpenSSH did not start')
}

function writeConfig(name: string, port: number, auth: string, hostKey: string, extra: string): string {
  const config = path.join(temp, name + '.conf')
  fs.writeFileSync(
    config,
    [
      `Port ${port}`,
      'ListenAddress 127.0.0.1',
      `HostKey ${temp}/${hostKey}`,
      `AuthorizedKeysFile ${temp}/${auth}.pub`,
      `PidFile ${temp}/${name}.pid`,
      'StrictModes no',
      'UsePAM no',
      'PubkeyAuthentication yes',
      'PasswordAuthentication no',
      'KbdInteractiveAuthentication no',
      `AllowUsers ${user}`,
      `Subsystem sftp ${SFTP_SERVER}`,
      'LogLevel ERROR',
      extra,
      '',
    ].join('\n'),
  )
  return config
}

const keygen = (name: string, passphrase = '') =>
  cp.execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', passphrase, '-f', path.join(temp, name)])

describe.skipIf(!available)('routes through real OpenSSH daemons', () => {
  let jumpPort = 0
  let targetPort = 0
  let routes: ReturnType<typeof createRoutes>
  const events: Array<{ name: string; type?: string }> = []
  const fault = { wrongKey: false, denyPort: false, paid: true }
  let target: Record<string, unknown>

  beforeAll(async () => {
    jumpPort = await freePort()
    targetPort = await freePort()
    for (const name of ['jump-host', 'target-host', 'jump-user']) keygen(name)
    keygen('target-user', 'fixture-passphrase')
    const forwarding = `MaxSessions 0\nAllowTcpForwarding local\nPermitOpen 127.0.0.1:${targetPort}`
    await startDaemon(writeConfig('jump', jumpPort, 'jump-user', 'jump-host', forwarding), jumpPort)
    await startDaemon(writeConfig('target', targetPort, 'target-user', 'target-host', 'AllowTcpForwarding no'), targetPort)
    const bastion = { id: 'jump', name: 'Real OpenSSH jump', host: '127.0.0.1', port: jumpPort, user }
    target = {
      id: 'target',
      name: 'Real OpenSSH target',
      host: '127.0.0.1',
      port: targetPort,
      user,
      networkAccess: { version: 1, mode: 'bastion', bastionId: 'jump' },
    }
    const keyOf = (id: string) => (id === 'jump' || fault.wrongKey ? 'jump-user' : 'target-user')
    routes = createRoutes({
      Client,
      utils,
      storage,
      directory: temp,
      authorize: async () => {
        if (!fault.paid) throw new Error('access_denied')
      },
      resolve: async () => ({ target: { ...target, port: fault.denyPort ? jumpPort : targetPort }, bastion }),
      credentials: async (server: { id: string }) => ({ privateKey: fs.readFileSync(path.join(temp, keyOf(server.id))) }),
      // every host key is trusted, and the target key's passphrase is given when asked
      send: (name: string, event: { id: string; type: string }) => {
        events.push({ name, ...event })
        if (name !== 'bastions:challenge') return
        const responses = event.type === 'authentication' ? ['fixture-passphrase'] : []
        setImmediate(() => routes.respond(event.id, { accept: true, responses }))
      },
    } as never)
  }, 60000)

  afterAll(async () => {
    routes?.closeAll()
    for (const daemon of daemons) daemon.kill()
    await pause(100)
    fs.rmSync(temp, { recursive: true, force: true })
  })

  it('runs a command on the target through the bastion, and copies a file both ways by SFTP', async () => {
    const client = (await routes.open(target as never)) as unknown as Client
    const out = await new Promise<string>((resolve, reject) =>
      client.exec('printf cyberdog-real-target', (error, stream) => {
        if (error) return reject(error)
        let text = ''
        stream.on('data', (data: Buffer) => (text += data))
        stream.on('close', () => resolve(text))
        stream.on('error', reject)
      }),
    )
    expect(out).toBe('cyberdog-real-target')
    const sftp = await new Promise<SFTPWrapper>((resolve, reject) =>
      client.sftp((error, s) => (error ? reject(error) : resolve(s))),
    )
    const data = crypto.randomBytes(65536)
    const local = path.join(temp, 'local-fixture.bin')
    const remote = path.join(temp, 'remote-fixture.bin')
    fs.writeFileSync(local, data)
    await new Promise<void>((resolve, reject) => sftp.fastPut(local, remote, e => (e ? reject(e) : resolve())))
    const read = await new Promise<Buffer>((resolve, reject) =>
      sftp.readFile(remote, (e, b) => (e ? reject(e) : resolve(b))),
    )
    expect(read.equals(data)).toBe(true)
    sftp.end()
    client.end()
    await pause(80)
    // the bastion's and the target's host keys are two separate trust decisions
    expect(events.filter(e => e.type === 'trust')).toHaveLength(2)
    expect(routes.active()).toBe(0)
  })

  it('tests a route, and refuses a wrong target key or a port the bastion does not open', async () => {
    await routes.open(target as never, { test: true } as never)
    fault.wrongKey = true
    await expect(routes.open(target as never)).rejects.toThrow(/authentication_failed/)
    fault.wrongKey = false
    fault.denyPort = true
    await expect(routes.open(target as never)).rejects.toThrow(/channel_refused/)
    fault.denyPort = false
  })

  it('refuses a target whose host key changed on the same address', async () => {
    const [, first] = daemons
    first?.kill()
    await new Promise(resolve => first?.once('exit', resolve))
    fs.rmSync(path.join(temp, 'target-host'))
    fs.rmSync(path.join(temp, 'target-host.pub'))
    keygen('target-host')
    daemons.push(cp.spawn(SSHD as string, ['-D', '-e', '-f', path.join(temp, 'target.conf')], { stdio: 'ignore' }))
    await pause(150)
    await expect(routes.open(target as never)).rejects.toThrow(/hostkey_changed/)
  })

  it('refuses a route when the access is not granted, and leaves nothing open', async () => {
    fault.paid = false
    await expect(routes.open(target as never)).rejects.toThrow(/access_denied/)
    expect(routes.active()).toBe(0)
  })
}, 120000)
