import { it } from 'vitest'
import assert from 'node:assert'
import { utils } from 'ssh2'
import * as typed1 from '../../../src/main/features/keys/ssh-keys'

// loose data on purpose: the modules are called untyped
const { generateValidatedKeyPair }: any = typed1

it('SSH key generation', async () => {
  await (async () => {
    const good = await generateValidatedKeyPair('ed25519', { comment: 'regression' })
    const blob = Buffer.from(good.public.split(' ')[1], 'base64')
    const truncated = Buffer.concat([blob.subarray(0, 19), blob.subarray(20)])
    truncated.writeUInt32BE(31, 15)
    const invalid = { ...good, public: 'ssh-ed25519 ' + truncated.toString('base64') }
    assert(utils.parseKey(invalid.public) instanceof Error, '31-byte Ed25519 public keys are invalid')
    let calls = 0
    const recovered = await generateValidatedKeyPair('ed25519', {}, (_, options, callback) =>
      callback(null, ++calls === 1 ? invalid : good),
    )
    assert.equal(calls, 2)
    assert.equal(recovered.public, good.public)
    assert(!(utils.parseKey(recovered.private) instanceof Error))
    await assert.rejects(
      generateValidatedKeyPair('ed25519', {}, (_, options, callback) => callback(null, invalid)),
      /Unable to generate/,
    )
    await assert.rejects(
      generateValidatedKeyPair('ed25519', {}, (_, options, callback) => callback(new Error('generation failed'))),
      /generation failed/,
    )
    console.log('invalid SSH key generation retries and errors ok')
  })()
})
