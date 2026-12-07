import { it } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { utils } from 'ssh2'
import * as typed1 from '../../../src/main/features/keys/local-ssh-keys'

// loose data on purpose: the modules are called untyped
const { homeLabel, listPrivateKeys, readPrivateKey }: any = typed1

it('local SSH keys', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-key-discovery-'))
  try {
    const keys = utils.generateKeyPairSync('rsa', { bits: 2048 }),
      locked = utils.generateKeyPairSync('rsa', { bits: 2048, passphrase: 'test-only', cipher: 'aes256-ctr' })
    fs.mkdirSync(path.join(dir, '.ssh', 'cyberdog'), { recursive: true })
    fs.mkdirSync(path.join(dir, '.config', 'ssh'), { recursive: true })
    fs.writeFileSync(path.join(dir, '.ssh', 'id_test'), keys.private)
    fs.writeFileSync(path.join(dir, '.ssh', 'id_test.pub'), keys.public)
    fs.writeFileSync(path.join(dir, '.ssh', 'config'), 'Host example\n HostName test')
    fs.writeFileSync(path.join(dir, '.config', 'ssh', 'encrypted.pem'), locked.private)
    const found = listPrivateKeys(dir)
    assert.equal(found.length, 2)
    assert.equal(found.filter(k => k.encrypted).length, 1)
    assert.deepEqual(found.map(k => k.label).sort(), [
      path.join('~', '.config', 'ssh', 'encrypted.pem'),
      path.join('~', '.ssh', 'id_test'),
    ])
    assert(!JSON.stringify(found).includes('BEGIN'))
    assert(!JSON.stringify(found).includes(keys.private))
    assert.equal(readPrivateKey(found.find(k => !k.encrypted).path).text, keys.private)
    assert.throws(() => readPrivateKey(path.join(dir, '.ssh', 'id_test.pub')), /invalid_ssh_key/)
    assert.throws(() => readPrivateKey('../relative'), /invalid_ssh_key/)
    console.log(
      'private key discovery: common directories, encrypted keys, bounded parsing, public/config exclusion, no key material in inventory',
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

it('a path of the home folder is shown from ~', () => {
  assert.equal(homeLabel('/home/ann/.ssh/id_ed25519', '/home/ann'), path.join('~', '.ssh', 'id_ed25519'))
  assert.equal(homeLabel('/home/annex/key', '/home/ann'), '/home/annex/key')
  assert.equal(homeLabel('/opt/keys/deploy', '/home/ann'), '/opt/keys/deploy')
  assert.equal(homeLabel('/home/ann', '/home/ann'), '/home/ann')
})
