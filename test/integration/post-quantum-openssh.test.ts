// A real OpenSSH 10.6+ daemon that only accepts post-quantum algorithms: the mlkem768x25519-sha256 key exchange, an
// ssh-mldsa44-ed25519 host key and an ssh-mldsa44-ed25519 user key (issue #7). ssh2 gets them from
// patches/ssh2+*.patch. Skipped when no such sshd is found: set CYBERDOG_TEST_PQ_SSHD to its path (the folder of
// sshd also holds ssh-keygen, sshd-session, sshd-auth and sftp-server in an OpenSSH build or Homebrew bottle).
import assert from 'node:assert/strict'
import cp from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { it } from 'vitest'
import { Client, utils, type ClientChannel, type SFTPWrapper } from 'ssh2'

/** the sshd to test and the folders of its companions, when it knows ssh-mldsa44-ed25519 */
function findDaemon(): { sshd: string; keygen: string; libexec: string } | null {
  const sshd = process.env.CYBERDOG_TEST_PQ_SSHD || '/usr/sbin/sshd'
  const root = path.dirname(path.dirname(sshd))
  const keygen = [path.join(root, 'bin/ssh-keygen'), 'ssh-keygen'].find(file => file === 'ssh-keygen' || fs.existsSync(file))
  if (!fs.existsSync(sshd) || !keygen) return null
  try {
    cp.execFileSync(keygen, ['-q', '-t', 'mldsa44-ed25519', '-N', '', '-f', path.join(os.tmpdir(), 'cyberdog-pq-probe')])
  } catch {
    return null
  } finally {
    for (const file of ['cyberdog-pq-probe', 'cyberdog-pq-probe.pub']) fs.rmSync(path.join(os.tmpdir(), file), { force: true })
  }
  return { sshd, keygen, libexec: path.join(root, 'libexec') }
}

const daemon = process.platform === 'win32' ? null : findDaemon()
const freePort = () =>
  new Promise<number>(resolve => {
    const server = net.createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo
      server.close(() => resolve(port))
    })
  })
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

it.skipIf(!daemon)(
  'connects to an OpenSSH server that only accepts post-quantum algorithms',
  async () => {
    const { sshd, keygen, libexec } = daemon!
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-pq-openssh-'))
    let child: cp.ChildProcess | undefined
    try {
      // the host key and a user key made by OpenSSH, another user key by ssh2 (as Cyberdog's key generator writes it),
      // both encrypted
      const passphrase = 'fixture-passphrase'
      cp.execFileSync(keygen, ['-q', '-t', 'mldsa44-ed25519', '-N', '', '-f', path.join(temp, 'host')])
      cp.execFileSync(keygen, ['-q', '-t', 'mldsa44-ed25519', '-N', passphrase, '-f', path.join(temp, 'openssh-user')])
      const generated = utils.generateKeyPairSync('mldsa44-ed25519' as 'ed25519', {
        comment: 'cyberdog-pq',
        passphrase,
        cipher: 'aes256-ctr',
        rounds: 4,
      })
      const users = { openssh: fs.readFileSync(path.join(temp, 'openssh-user')), cyberdog: generated.private }
      fs.writeFileSync(
        path.join(temp, 'authorized_keys'),
        fs.readFileSync(path.join(temp, 'openssh-user.pub'), 'utf8') + generated.public + '\n',
      )
      const port = await freePort()
      const helpers = ['sshd-session', 'sshd-auth']
        .filter(name => fs.existsSync(path.join(libexec, name)))
        .map(name => `${name === 'sshd-session' ? 'SshdSessionPath' : 'SshdAuthPath'} ${path.join(libexec, name)}`)
      const sftp = [path.join(libexec, 'sftp-server'), '/usr/libexec/sftp-server', '/usr/lib/openssh/sftp-server'].find(
        fs.existsSync,
      )
      const config = path.join(temp, 'sshd_config')
      fs.writeFileSync(
        config,
        [
          `Port ${port}`,
          'ListenAddress 127.0.0.1',
          `HostKey ${temp}/host`,
          `AuthorizedKeysFile ${temp}/authorized_keys`,
          `PidFile ${temp}/sshd.pid`,
          'KexAlgorithms mlkem768x25519-sha256',
          'HostKeyAlgorithms ssh-mldsa44-ed25519',
          'PubkeyAcceptedAlgorithms ssh-mldsa44-ed25519',
          'StrictModes no',
          'UsePAM no',
          'PasswordAuthentication no',
          'KbdInteractiveAuthentication no',
          `AllowUsers ${os.userInfo().username}`,
          sftp ? `Subsystem sftp ${sftp}` : '',
          ...helpers,
          'LogLevel ERROR',
        ].join('\n') + '\n',
      )
      child = cp.spawn(sshd, ['-D', '-e', '-f', config], { stdio: ['ignore', 'ignore', 'pipe'] })
      let log = ''
      child.stderr?.on('data', data => (log += data))
      for (let tries = 0; ; tries++) {
        if (child.exitCode !== null) throw new Error('OpenSSH daemon failed: ' + log)
        const ready = await new Promise<boolean>(resolve => {
          const socket = net.connect(port, '127.0.0.1')
          socket.once('connect', () => (socket.destroy(), resolve(true)))
          socket.once('error', () => resolve(false))
        })
        if (ready) break
        if (tries > 40) throw new Error('OpenSSH did not start: ' + log)
        await pause(50)
      }

      for (const privateKey of Object.values(users)) {
        const client = new Client()
        const negotiated = new Promise<{ kex: string; serverHostKey: string }>(resolve => client.once('handshake', resolve))
        const fingerprints: string[] = []
        await new Promise<void>((resolve, reject) => {
          client.once('ready', resolve).once('error', reject)
          // Cyberdog's defaults: no algorithm list, the host key trusted on first use
          client.connect({
            host: '127.0.0.1',
            port,
            username: os.userInfo().username,
            privateKey,
            passphrase,
            hostHash: 'sha256',
            hostVerifier: (fingerprint: string) => (fingerprints.push(fingerprint), true),
            readyTimeout: 15000,
          } as Parameters<Client['connect']>[0])
        })
        assert.deepEqual(
          { kex: (await negotiated).kex, serverHostKey: (await negotiated).serverHostKey },
          { kex: 'mlkem768x25519-sha256', serverHostKey: 'ssh-mldsa44-ed25519' },
        )
        const hostLine = fs.readFileSync(path.join(temp, 'host.pub'), 'utf8').split(' ')
        const expected = (await import('node:crypto'))
          .createHash('sha256')
          .update(Buffer.from(hostLine[1], 'base64'))
          .digest('hex')
        assert.deepEqual(fingerprints, [expected])

        const output = await new Promise<string>((resolve, reject) =>
          client.exec('printf cyberdog-post-quantum', (error, stream: ClientChannel) => {
            if (error) return reject(error)
            let out = ''
            stream.on('data', (data: Buffer) => (out += data)).on('close', () => resolve(out))
          }),
        )
        assert.equal(output, 'cyberdog-post-quantum')
        if (sftp) {
          const ftp = await new Promise<SFTPWrapper>((resolve, reject) =>
            client.sftp((error, wrapper) => (error ? reject(error) : resolve(wrapper))),
          )
          const entries = await new Promise<string[]>((resolve, reject) =>
            ftp.readdir(temp, (error, list) => (error ? reject(error) : resolve(list.map(item => item.filename)))),
          )
          assert(entries.includes('authorized_keys'))
          ftp.end()
        }
        client.end()
      }
    } finally {
      child?.kill()
      await pause(100)
      fs.rmSync(temp, { recursive: true, force: true })
    }
  },
  60000,
)
