// Post-quantum SSH (issue #7), added to ssh2 by patches/ssh2+*.patch: ssh-mldsa44-ed25519 keys read, generated and
// checked against OpenSSH 10.6 (fixtures made by its ssh-keygen), and the mlkem768x25519-sha256 key exchange.
// test/integration/post-quantum-openssh.test.ts connects to a real OpenSSH 10.6 daemon.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { Client, Server, utils, type ParsedKey } from 'ssh2'
import { generateValidatedKeyPair, publicInfo } from '../../../src/main/features/keys/ssh-keys'
import { UNSUPPORTED_KEY_TYPE } from '../../../src/main/core/ssh-connector'

const fixtures = path.join(__dirname, '../../fixtures/post-quantum')
const fixture = (name: string) => fs.readFileSync(path.join(fixtures, name))
const PASSPHRASE = 'fixture-passphrase'
const parsed = (key: ReturnType<typeof utils.parseKey>): ParsedKey => {
  if (key instanceof Error || Array.isArray(key)) throw key instanceof Error ? key : new Error('several keys')
  return key
}

/** the signature of an armored SSHSIG file and the data it signs (PROTOCOL.sshsig) */
function sshsig(armored: string, message: Buffer): { signature: Buffer; signed: Buffer } {
  const data = Buffer.from(armored.replace(/-----[^-]+-----/g, '').replace(/\s/g, ''), 'base64')
  let pos = 10 // "SSHSIG" and its version
  const read = (buffer: Buffer) => {
    const length = buffer.readUInt32BE(pos)
    const value = buffer.subarray(pos + 4, pos + 4 + length)
    pos += 4 + length
    return value
  }
  read(data) // public key
  const namespace = read(data)
  const reserved = read(data)
  const hash = read(data)
  const blob = read(data)
  pos = 0
  read(blob) // signature type
  const signature = read(blob)
  const field = (value: Buffer) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(value.length)
    return Buffer.concat([length, value])
  }
  const digest = crypto.createHash(hash.toString()).update(message).digest()
  const signed = Buffer.concat([Buffer.from('SSHSIG'), field(namespace), field(reserved), field(hash), field(digest)])
  return { signature, signed }
}

it('reads ssh-mldsa44-ed25519 keys and signatures made by OpenSSH 10.6', () => {
  const publicLine = fixture('id_mldsa44_ed25519.pub').toString().trim()
  const publicKey = parsed(utils.parseKey(publicLine))
  expect(publicKey.type).toBe('ssh-mldsa44-ed25519')
  expect(publicKey.isPrivateKey()).toBe(false)

  const encrypted = utils.parseKey(fixture('id_mldsa44_ed25519'))
  assert(encrypted instanceof Error && /passphrase/.test(encrypted.message), 'the passphrase is asked for')
  assert(utils.parseKey(fixture('id_mldsa44_ed25519'), 'wrong') instanceof Error)
  const privateKey = parsed(utils.parseKey(fixture('id_mldsa44_ed25519'), PASSPHRASE))
  expect(privateKey.isPrivateKey()).toBe(true)
  expect(privateKey.comment).toBe('openssh-10.6-fixture')
  expect(privateKey.getPublicSSH().equals(publicKey.getPublicSSH())).toBe(true)

  // the ssh-keygen -l fingerprint of the key
  const info = publicInfo(publicLine)
  expect(info.type).toBe('ssh-mldsa44-ed25519')
  expect(info.fingerprint).toMatch(/^SHA256:[\w+/]{43}$/)

  const message = fixture('message.txt')
  const { signature, signed } = sshsig(fixture('message.txt.sig').toString(), message)
  expect(signature.length).toBe(2420 + 64)
  expect(publicKey.verify(signed, signature)).toBe(true)
  expect(publicKey.verify(Buffer.concat([signed, Buffer.from('!')]), signature)).toBe(false)
  for (const index of [0, 2420]) {
    // the ML-DSA-44 half, then the Ed25519 half: each one is checked
    const tampered = Buffer.from(signature)
    tampered[index + 10] ^= 1
    expect(publicKey.verify(signed, tampered)).toBe(false)
  }
  const own = privateKey.sign(signed) as Buffer
  expect(publicKey.verify(signed, own)).toBe(true)
})

it('generates ssh-mldsa44-ed25519 keys in the OpenSSH format, encrypted with their passphrase', async () => {
  const pair = await generateValidatedKeyPair('mldsa44-ed25519', {
    comment: 'cyberdog',
    passphrase: PASSPHRASE,
    cipher: 'aes256-ctr',
    rounds: 4,
  })
  expect(pair.public).toMatch(/^ssh-mldsa44-ed25519 [\w+/=]+ cyberdog$/)
  expect(pair.private).toMatch(/^-----BEGIN OPENSSH PRIVATE KEY-----\n/)
  assert(utils.parseKey(pair.private) instanceof Error, 'encrypted')
  const privateKey = parsed(utils.parseKey(pair.private, PASSPHRASE))
  const publicKey = parsed(utils.parseKey(pair.public))
  const data = crypto.randomBytes(100)
  expect(publicKey.verify(data, privateKey.sign(data) as Buffer)).toBe(true)
})

it('tells an unknown key type apart from a wrong passphrase', () => {
  // an unencrypted key renamed to a type nobody knows
  const { private: key } = utils.generateKeyPairSync('mldsa44-ed25519' as 'ed25519')
  const body = Buffer.from(key.split('\n').slice(1, -2).join(''), 'base64')
  const renamed = Buffer.from(body.toString('latin1').replaceAll('mldsa44', 'mldsa99'), 'latin1').toString('base64')
  const error = utils.parseKey(`-----BEGIN OPENSSH PRIVATE KEY-----\n${renamed}\n-----END OPENSSH PRIVATE KEY-----`)
  assert(error instanceof Error)
  expect(error.message).toMatch(UNSUPPORTED_KEY_TYPE)
  const wrong = utils.parseKey(fixture('id_mldsa44_ed25519'), 'wrong')
  assert(wrong instanceof Error)
  expect(wrong.message).not.toMatch(UNSUPPORTED_KEY_TYPE)
})

it('negotiates mlkem768x25519-sha256 with an ssh-mldsa44-ed25519 host key and user key', async () => {
  const host = utils.generateKeyPairSync('mldsa44-ed25519' as 'ed25519')
  const user = parsed(utils.parseKey(fixture('id_mldsa44_ed25519'), PASSPHRASE))
  const server = new Server({ hostKeys: [host.private] }, client => {
    client
      .on('authentication', context => {
        const accepted =
          context.method === 'publickey' &&
          context.key.algo === 'ssh-mldsa44-ed25519' &&
          context.key.data.equals(user.getPublicSSH()) &&
          (!context.signature || user.verify(context.blob as Buffer, context.signature))
        return accepted ? context.accept() : context.reject(['publickey'])
      })
      .on('ready', () => client.end())
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const client = new Client()
    const negotiated = new Promise<{ kex: string; serverHostKey: string }>(resolve => client.once('handshake', resolve))
    let hostKey: Buffer | undefined
    await new Promise<void>((resolve, reject) => {
      client.once('ready', resolve).once('error', reject)
      client.connect({
        host: '127.0.0.1',
        port: (server.address() as { port: number }).port,
        username: 'cyberdog',
        privateKey: fixture('id_mldsa44_ed25519'),
        passphrase: PASSPHRASE,
        // only what OpenSSH servers restricted to post-quantum algorithms accept
        algorithms: { kex: ['mlkem768x25519-sha256'], serverHostKey: ['ssh-mldsa44-ed25519'] },
        hostVerifier: (key: Buffer) => ((hostKey = key), true),
        // @types/ssh2 does not list the post-quantum algorithm names
      } as unknown as Parameters<Client['connect']>[0])
    })
    client.end()
    expect(await negotiated).toMatchObject({ kex: 'mlkem768x25519-sha256', serverHostKey: 'ssh-mldsa44-ed25519' })
    expect(hostKey?.equals(parsed(utils.parseKey(host.public)).getPublicSSH())).toBe(true)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})

it('prefers mlkem768x25519-sha256 and keeps post-quantum host keys last', async () => {
  // ssh2 lists its defaults in its KEXINIT: a host key the user already trusts stays the one negotiated
  const { DEFAULT_KEX, DEFAULT_SERVER_HOST_KEY } = await import('ssh2/lib/protocol/constants.js')
  expect(DEFAULT_KEX[0]).toBe('mlkem768x25519-sha256')
  expect(DEFAULT_SERVER_HOST_KEY.at(-1)).toBe('ssh-mldsa44-ed25519')
})
