import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../src/renderer/src/features/vaults/vault-providers', () => ({
  VAULT_PROVIDERS: { hashicorp: 'HashiCorp Vault · KV v2', onepassword: '1Password' },
}))

const { connectorFields, mappingFields, unlockLabel } =
  await import('../../../src/renderer/src/features/vaults/vault-form')
const { signInErrorKey, teamErrorKey } = await import('../../../src/renderer/src/features/account/account-errors')

const t = (key: string): string => key

describe('vault connector form', () => {
  it('gives a new HashiCorp connector its defaults', () => {
    const fields = connectorFields('hashicorp', null, t)
    expect(fields.map(field => field.name)).toEqual([
      'name',
      'url',
      'mount',
      'prefix',
      'namespace',
      'token',
      'rememberToken',
    ])
    expect(fields[0]?.value).toBe('HashiCorp Vault · KV v2')
    expect(fields.find(field => field.name === 'mount')?.value).toBe('secret')
    expect(fields.find(field => field.name === 'token')?.placeholder).toBe('')
  })

  it('keeps the saved token and the values of an existing connector', () => {
    const existing = { id: 'v1', provider: 'hashicorp' as const, name: 'Prod', url: 'https://v', hasSavedToken: true }
    const fields = connectorFields('hashicorp', existing, t)
    expect(fields[0]?.value).toBe('Prod')
    expect(fields.find(field => field.name === 'url')?.value).toBe('https://v')
    expect(fields.find(field => field.name === 'token')?.placeholder).toBe('vault.keep_token')
    expect(fields.find(field => field.name === 'rememberToken')?.value).toBe(true)
  })

  it('asks a token to unlock only the vaults that need one', () => {
    expect(unlockLabel('hashicorp')).toBe('vault.token')
    expect(unlockLabel('onepassword')).toBeUndefined()
  })

  it('maps the fields of the entries', () => {
    const connector = { id: 'v1', provider: 'onepassword' as const, name: '1P', mapping: { host: 'hostname' } }
    const fields = mappingFields(connector, t)
    expect(fields).toHaveLength(6)
    expect(fields[0]).toMatchObject({ name: 'host', value: 'hostname' })
    expect(fields[1]).toMatchObject({ name: 'user', value: '' })
  })
})

describe('account errors', () => {
  it('translates the known errors, and the others as a generic one', () => {
    expect(signInErrorKey(new Error('otp_invalid'))).toBe('account.err.otp_invalid')
    expect(signInErrorKey(new Error('boom'))).toBe('account.err.unknown')
    expect(teamErrorKey(new Error('invite_limit'))).toBe('team.invite_limit')
    expect(teamErrorKey(new Error('owner_required'))).toBe('account.denied')
    expect(teamErrorKey(new Error('boom'))).toBe('account.error')
  })
})
