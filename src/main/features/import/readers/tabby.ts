// Tabby: the SSH profiles of config.yaml, in their groups. Passwords stay in Tabby's vault.
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import { checkSize, joinGroup, type Entry } from './common'

interface Profile {
  type?: string
  name?: string
  group?: string
  options?: { host?: string; port?: number | string; user?: string; privateKeys?: unknown[]; auth?: string }
}

/** the first private key, a path (file:// URLs are converted) */
function keyOf(keys: unknown[] | undefined): string | undefined {
  const key = Array.isArray(keys) ? keys[0] : undefined
  if (typeof key !== 'string' || !key.startsWith('file://')) return typeof key === 'string' ? key : undefined
  try {
    return fileURLToPath(key)
  } catch {
    return undefined
  }
}

export function tabby(text: string): Entry[] {
  checkSize(text)
  const doc = (yaml.load(text, { schema: yaml.JSON_SCHEMA }) || {}) as { groups?: unknown; profiles?: unknown }
  const groupList = (Array.isArray(doc.groups) ? doc.groups : []) as Array<{ id?: string; name?: string } | null>
  const groups = new Map(groupList.map(group => [group?.id, group?.name]))
  const profiles = (Array.isArray(doc.profiles) ? doc.profiles : []) as Array<Profile | null>
  return profiles.flatMap(profile => {
    const options = profile?.options ?? {}
    if (profile?.type !== 'ssh' || !options.host) return []
    return [
      {
        ...{
          name: String(profile.name || options.host),
          group: joinGroup([groups.get(profile.group) ?? profile.group]),
        },
        ...{
          type: 'ssh',
          host: String(options.host),
          port: Number(options.port) || 22,
          user: String(options.user || ''),
        },
        ...{ key: keyOf(options.privateKeys), pw: options.auth === 'publicKey' ? 'none' : 'external' },
      } as Entry,
    ]
  })
}
