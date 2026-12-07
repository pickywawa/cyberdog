// SSH public keys: read and fingerprinted, generated (and checked), kept by Cyberdog in ~/.ssh/cyberdog with their
// names in a saved list, and installed in (or read from) a server's authorized_keys.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { utils, type ParsedKey } from 'ssh2'
import type { AuthorizedKey, KeyGeneration, LocalKey } from '@shared/ops/types'
import { readList, writeList } from '../../core/persistent-list'

type KeyPairReturn = ReturnType<typeof utils.generateKeyPairSync>

export interface PublicKeyInfo {
  type: string
  /** SHA256:… as ssh-keygen -l prints it */
  fingerprint: string
  /** "type base64 comment", normalized */
  publicKey: string
}

const KEY_PREFIX = /^(ssh-|ecdsa-)/
const isKey = (key: ReturnType<typeof utils.parseKey>): key is ParsedKey =>
  !(key instanceof Error) && !Array.isArray(key)

/** the type, fingerprint and normalized line of a public key; throws when it is not one */
export function publicInfo(text: string): PublicKeyInfo {
  const line = text.trim()
  if (line.length > 64000 || /[\r\n\0]/.test(line) || !KEY_PREFIX.test(line)) throw new Error('Invalid SSH public key')
  const key = utils.parseKey(line)
  if (!isKey(key)) throw new Error('Invalid SSH public key')
  const blob = key.getPublicSSH()
  const comment = line.split(/\s+/).slice(2).join(' ')
  const fingerprint = 'SHA256:' + crypto.createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')
  return {
    type: key.type,
    fingerprint,
    publicKey: `${key.type} ${blob.toString('base64')}${comment ? ' ' + comment : ''}`,
  }
}

type KeyOptions = { bits?: number; comment?: string; passphrase?: string; cipher?: string; rounds?: number }
type Generate = (type: string, options: KeyOptions, done: (error: Error | null, pair: KeyPairReturn) => void) => void

/** both halves parse, and the private key holds the public one */
function validPair(pair: KeyPairReturn, passphrase: string | undefined): boolean {
  try {
    const publicKey = utils.parseKey(publicInfo(pair.public).publicKey)
    const privateKey = utils.parseKey(pair.private, passphrase)
    return isKey(publicKey) && isKey(privateKey) && privateKey.getPublicSSH().equals(publicKey.getPublicSSH())
  } catch {
    return false
  }
}

/** ssh2 can strip significant leading zero bytes from Ed25519 public keys: a pair is checked, and made again if needed */
export async function generateValidatedKeyPair(
  type: string,
  options: KeyOptions,
  generate: Generate = utils.generateKeyPair as unknown as Generate,
): Promise<KeyPairReturn> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const pair = await new Promise<KeyPairReturn>((resolve, reject) =>
      generate(type, options, (error, result) => (error ? reject(error) : resolve(result))),
    )
    if (validPair(pair, options.passphrase)) return pair
  }
  throw new Error('Unable to generate a valid SSH key pair. Please try again.')
}

/** a key of the saved list: where its files are */
interface SavedKey {
  id: string
  name: string
  publicPath: string
  privatePath?: string
  created: number
}

const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max

/** the types Cyberdog generates: mldsa44-ed25519 is OpenSSH 10's post-quantum composite (see patches/ssh2+*.patch) */
const KEY_TYPES = ['ed25519', 'rsa', 'mldsa44-ed25519']

function checkGeneration({ name, type = 'ed25519', passphrase = '', comment = '' }: KeyGeneration): void {
  const validName = isText(name, 100) && !!name.trim()
  const validComment = isText(comment, 200) && !/[\r\n\0]/.test(comment)
  if (!validName || !KEY_TYPES.includes(type) || !isText(passphrase, 1024) || !validComment)
    throw new Error('Invalid SSH key options')
}

/** the private key next to a public one (id_ed25519 for id_ed25519.pub), when there is one */
function privateFileOf(file: string): string | undefined {
  const candidate = file.endsWith('.pub') ? file.slice(0, -4) : undefined
  return candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? candidate : undefined
}

/** a saved key with what its files say */
export type DescribedKey = SavedKey & PublicKeyInfo & { encrypted: boolean; hasPrivate: boolean }

/** the keys Cyberdog made or imported: their files in a folder, their names in a saved list */
export class KeyStore {
  constructor(
    private readonly directory: string,
    private readonly registry: string,
  ) {}

  list(): LocalKey[] {
    return this.saved().map(item => {
      try {
        return this.describe(item)
      } catch (error) {
        return { id: item.id, name: item.name, error: (error as Error).message }
      }
    })
  }

  get(id: string): DescribedKey {
    const item = this.saved().find(saved => saved.id === id)
    if (!item) throw new Error('SSH key not found')
    return this.describe(item)
  }

  async generate(options: KeyGeneration): Promise<DescribedKey & { privatePath: string }> {
    checkGeneration(options)
    const { name, type = 'ed25519', passphrase = '', comment = '' } = options
    const secret = passphrase ? { passphrase, cipher: 'aes256-ctr', rounds: 32 } : {}
    const pair = await generateValidatedKeyPair(type, { bits: 4096, comment, ...secret })
    fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    const id = crypto.randomUUID()
    const file = path.join(this.directory, `id_${type}_${id}`)
    fs.writeFileSync(file, pair.private, { mode: 0o600, flag: 'wx' })
    try {
      const item = { id, name: name.trim(), privatePath: file, publicPath: file + '.pub', created: Date.now() }
      return { ...this.save(item, pair.public), privatePath: file }
    } catch (error) {
      fs.unlinkSync(file)
      throw error
    }
  }

  /** a public key file (and its private key next to it); the key already kept when its fingerprint is known */
  importPublic(file: string): LocalKey {
    if (fs.statSync(file).size > 64000) throw new Error('SSH public key exceeds size limit')
    const info = publicInfo(fs.readFileSync(file, 'utf8'))
    const duplicate = this.list().find(key => key.fingerprint === info.fingerprint)
    if (duplicate) return duplicate
    const id = crypto.randomUUID()
    const item = {
      ...{ id, name: path.basename(file), publicPath: path.join(this.directory, id + '.pub') },
      ...{ privatePath: privateFileOf(file), created: Date.now() },
    }
    return this.save(item, info.publicKey)
  }

  private saved(): SavedKey[] {
    return readList(this.registry) as SavedKey[]
  }

  private describe(item: SavedKey): DescribedKey {
    const info = publicInfo(fs.readFileSync(item.publicPath, 'utf8'))
    const hasPrivate = !!item.privatePath && fs.existsSync(item.privatePath)
    const encrypted = hasPrivate && utils.parseKey(fs.readFileSync(item.privatePath as string)) instanceof Error
    return { ...item, ...info, encrypted, hasPrivate }
  }

  private save(item: SavedKey, publicKey: string): DescribedKey {
    fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    fs.writeFileSync(item.publicPath, publicKey + '\n', { mode: 0o644, flag: 'wx' })
    try {
      writeList(this.registry, [...this.saved(), item])
    } catch (error) {
      fs.unlinkSync(item.publicPath)
      throw error
    }
    return this.describe(item)
  }
}

export const createKeyStore = (directory: string, registry: string): KeyStore => new KeyStore(directory, registry)

const quote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`

/** the script adding a public key to the server's authorized_keys (once; never through a symlink) */
export function installScript(publicKey: string): string {
  const info = publicInfo(publicKey)
  return `set -eu
umask 077
d="$HOME/.ssh"
[ ! -L "$d" ] || { echo 'Refusing a symlink for .ssh'; exit 1; }
mkdir -p "$d"
chmod 700 "$d"
lock="$d/.cyberdog-key-install"
mkdir "$lock" 2>/dev/null || { echo 'Another key installation is in progress'; exit 1; }
trap 'rmdir "$lock"' 0
f="$d/authorized_keys"
[ ! -L "$f" ] || { echo 'Refusing a symlink for authorized_keys'; exit 1; }
[ -e "$f" ] || (set -C; : > "$f")
[ -f "$f" ] || exit 1
chmod 600 "$f"
if awk -v type=${quote(info.type)} -v key=${quote(info.publicKey.split(' ')[1] ?? '')} '/^[[:space:]]*#/ {next} {for(i=2;i<=NF;i++) if($i==key && $(i-1)==type) found=1} END {exit !found}' "$f"; then
 echo EXISTS
else
 printf '\\n%s\\n' ${quote(info.publicKey)} >> "$f"
 echo ADDED
fi
`
}

/** a line of authorized_keys: its key, after the options (quoted options may hold spaces and key-like text) */
function authorizedKey(line: string, index: number): (AuthorizedKey & { line: number }) | null {
  const tokens = line.match(/(?:[^\s"\\]|\\.|"(?:[^"\\]|\\.)*")+/g) ?? []
  const keyIndex = KEY_PREFIX.test(tokens[0] ?? '') ? 0 : 1
  if (!KEY_PREFIX.test(tokens[keyIndex] ?? '')) return null
  try {
    const info = publicInfo(tokens.slice(keyIndex).join(' '))
    return { ...info, line: index + 1, name: info.publicKey.split(/\s+/).slice(2).join(' ') || info.type }
  } catch {
    return null
  }
}

/** the keys of an authorized_keys file, with their line; comments and unreadable lines are left out */
export function parseAuthorizedKeys(contents: string): Array<AuthorizedKey & { line: number }> {
  return contents
    .split(/\r?\n/)
    .map((line, index) => (line.trim() && !line.trim().startsWith('#') ? authorizedKey(line, index) : null))
    .filter(key => key !== null)
}
