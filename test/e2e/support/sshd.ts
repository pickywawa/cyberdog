// A real OpenSSH server on 127.0.0.1, authenticated with a throw-away key, for the end-to-end scenarios.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

const SSHD_CANDIDATES = ['/usr/sbin/sshd', process.env.CYBERDOG_TEST_SSHD]
const SFTP_CANDIDATES = ['/usr/libexec/sftp-server', '/usr/lib/openssh/sftp-server', '/usr/lib/ssh/sftp-server']

export interface Sshd {
  port: number
  userKey: string
  stop(): void
}

const existing = (files: (string | undefined)[]) => files.find(f => !!f && fs.existsSync(f))

export const sshdAvailable = () => !!existing(SSHD_CANDIDATES) && !!existing(SFTP_CANDIDATES)

function freePort(): Promise<number> {
  return new Promise(resolve => {
    const server = net.createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo
      server.close(() => resolve(port))
    })
  })
}

function canConnect(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = net.connect(port, '127.0.0.1')
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
}

function writeConfig(dir: string, port: number, sftp: string) {
  const config = [
    `Port ${port}`,
    'ListenAddress 127.0.0.1',
    `HostKey ${dir}/host`,
    `AuthorizedKeysFile ${dir}/user.pub`,
    `PidFile ${dir}/sshd.pid`,
    'StrictModes no',
    'UsePAM no',
    'PasswordAuthentication no',
    'KbdInteractiveAuthentication no',
    `Subsystem sftp ${sftp}`,
  ]
  fs.writeFileSync(path.join(dir, 'sshd.conf'), config.join('\n') + '\n')
}

export async function startSshd(dir: string): Promise<Sshd> {
  const bin = existing(SSHD_CANDIDATES)
  const sftp = existing(SFTP_CANDIDATES)
  if (!bin || !sftp) throw new Error('OpenSSH sshd and sftp-server are needed')
  for (const name of ['host', 'user'])
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path.join(dir, name)])
  const port = await freePort()
  writeConfig(dir, port, sftp)
  const child: ChildProcess = spawn(bin, ['-D', '-e', '-f', path.join(dir, 'sshd.conf')], { stdio: 'ignore' })
  for (let i = 0; i < 50; i++) {
    if (await canConnect(port)) return { port, userKey: path.join(dir, 'user'), stop: () => child.kill() }
    await new Promise(r => setTimeout(r, 100))
  }
  child.kill()
  throw new Error('sshd did not start')
}
