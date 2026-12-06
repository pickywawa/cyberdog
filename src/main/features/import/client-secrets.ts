// Password decoders for bookmarks saved by other clients. Each returns the clear password, or null when the value
// cannot be decoded (wrong master password, unknown format). Nothing here touches the disk.
import crypto from 'node:crypto'
import { pbkdf } from 'bcrypt-pbkdf'
import nacl from 'tweetnacl'

// ---------- WinSCP (no master password): a fixed substitution, the key is the user name + the host name ----------
const WINSCP_MAGIC = 0xa3
const WINSCP_FLAG = 0xff

function winscpBytes(hex: unknown): number[] | null {
  if (typeof hex !== 'string' || !/^[0-9A-F]*$/.test(hex) || hex.length % 2) return null
  const bytes: number[] = []
  for (let i = 0; i < hex.length; i += 2) bytes.push(~(parseInt(hex.slice(i, i + 2), 16) ^ WINSCP_MAGIC) & 0xff)
  return bytes
}

/** a value protected by a master password starts with the flag then 0x01 ("A35D"): it cannot be read without it */
export const winscpIsMaster = (hex: string | undefined): boolean => /^A35D/.test(hex || '')

/** the length of the password and where it starts (after the shift byte and its random bytes) */
function winscpLayout(bytes: number[]): { length: number; start: number } | null {
  const at = (i: number): number => bytes[i] ?? 0
  const flag = at(0)
  let length = flag
  let i = 1
  if (flag === WINSCP_FLAG) {
    const version = at(i++)
    if (version === 0x00) length = at(i++)
    else if (version === 0x02) {
      length = (at(i) << 8) + at(i + 1)
      i += 2
    } else return null
  }
  const start = i + 1 + at(i)
  return start + length > bytes.length ? null : { length, start }
}

export function winscpPassword(hex: string, user: string, host: string): string | null {
  const bytes = winscpBytes(hex)
  if (!bytes?.length || winscpIsMaster(hex)) return null
  const layout = winscpLayout(bytes)
  if (!layout) return null
  const text = Buffer.from(bytes.slice(layout.start, layout.start + layout.length)).toString('utf8')
  if (bytes[0] !== WINSCP_FLAG) return text
  const key = (user || '') + (host || '')
  return text.startsWith(key) ? text.slice(key.length) : null
}

// ---------- FileZilla: base64 in clear unless a master password is set ----------
/** no encoding attribute: clear text (FileZilla before 3.26) */
export function filezillaPassword(
  value: string | null | undefined,
  encoding: string | null | undefined,
): string | null {
  if (!encoding) return String(value || '')
  return encoding === 'base64' ? Buffer.from(value || '', 'base64').toString('utf8') : null
}

// ---------- rclone: "obscured" values use a fixed AES-CTR key (rclone/fs/config/obscure) ----------
const RCLONE_KEY = Buffer.from('9c935b48730a554d6bfd7c63c886a92bd390198eb8128afbf4de162b8b95f638', 'hex')

export function rcloneReveal(value: unknown): string | null {
  try {
    const bytes = Buffer.from(String(value).trim(), 'base64url')
    if (bytes.length < 16) return null
    const decipher = crypto.createDecipheriv('aes-256-ctr', RCLONE_KEY, bytes.subarray(0, 16))
    return Buffer.concat([decipher.update(bytes.subarray(16)), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

// an encrypted rclone.conf: NaCl secretbox, key = sha256("[" + password + "][rclone-config]"), 24-byte nonce first
const RCLONE_HEADER = 'RCLONE_ENCRYPT_V0:'

export const rcloneIsEncrypted = (text: string): boolean =>
  String(text)
    .split(/\r?\n/)
    .some(line => line.trim() === RCLONE_HEADER)

export function rcloneDecryptConfig(text: string, password: string | undefined): string | null {
  const lines = String(text).split(/\r?\n/)
  const at = lines.findIndex(line => line.trim() === RCLONE_HEADER)
  if (at < 0 || !password) return null
  const box = Buffer.from(lines.slice(at + 1).join(''), 'base64')
  if (box.length < 24 + 16) return null
  const key = crypto.createHash('sha256').update(`[${password}][rclone-config]`).digest()
  const opened = nacl.secretbox.open(
    new Uint8Array(box.subarray(24)),
    new Uint8Array(box.subarray(0, 24)),
    new Uint8Array(key),
  )
  return opened ? Buffer.from(opened).toString('utf8') : null
}

// ---------- SecureCRT "Password V2" ----------
// 02: AES-256-CBC, key = sha256(config passphrase, empty when none), zero IV.
// 03: key and IV from bcrypt_pbkdf(passphrase, 16-byte salt, 48 bytes, 16 rounds).
// The plain text: uint32 LE length, password, sha256(password), random padding.

function securecrtKey(version: string, data: Buffer, passphrase: string) {
  if (version === '02')
    return { data, key: crypto.createHash('sha256').update(passphrase, 'utf8').digest(), iv: Buffer.alloc(16) }
  if (data.length < 32) return null
  const salt = data.subarray(0, 16)
  const derived = Buffer.alloc(48)
  const pass = Buffer.from(passphrase, 'utf8')
  pbkdf(pass, pass.length, salt, salt.length, derived, derived.length, 16)
  return { data: data.subarray(16), key: derived.subarray(0, 32), iv: derived.subarray(32, 48) }
}

/** the password of the plain text, when its checksum matches */
function securecrtPlain(plain: Buffer): string | null {
  const length = plain.readUInt32LE(0)
  if (4 + length + 32 > plain.length) return null
  const password = plain.subarray(4, 4 + length)
  const sum = plain.subarray(4 + length, 4 + length + 32)
  return crypto.createHash('sha256').update(password).digest().equals(sum) ? password.toString('utf8') : null
}

export function securecrtPassword(value: unknown, passphrase = ''): string | null {
  const found = /^(0[23]):([0-9a-f]+)$/i.exec(String(value || '').trim())
  if (!found) return null
  const cipher = securecrtKey(found[1] as string, Buffer.from(found[2] as string, 'hex'), passphrase)
  if (!cipher?.data.length || cipher.data.length % 16) return null
  try {
    const decipher = crypto.createDecipheriv('aes-256-cbc', cipher.key, cipher.iv)
    decipher.setAutoPadding(false)
    return securecrtPlain(Buffer.concat([decipher.update(cipher.data), decipher.final()]))
  } catch {
    return null
  }
}

// ---------- MobaXterm with a master password: AES-256-CFB8, key = sha512(master)[0:32], IV = AES-ECB(key, 0) ----------
// No integrity check exists: a wrong master password yields bytes that are not readable text.

/** CFB8 by hand on top of ECB: Electron's BoringSSL does not always expose aes-256-cfb8 */
function cfb8Decrypt(key: Buffer, cipher: Buffer): Buffer {
  const ecb = crypto.createCipheriv('aes-256-ecb', key, null)
  ecb.setAutoPadding(false)
  let register = ecb.update(Buffer.alloc(16))
  const plain = Buffer.alloc(cipher.length)
  for (let i = 0; i < cipher.length; i++) {
    plain[i] = (ecb.update(register)[0] as number) ^ (cipher[i] as number)
    register = Buffer.concat([register.subarray(1), cipher.subarray(i, i + 1)])
  }
  return plain
}

export function mobaxtermPassword(value: string, master: string | undefined): string | null {
  if (!master || !value) return null
  try {
    const key = crypto.createHash('sha512').update(master, 'utf8').digest().subarray(0, 32)
    const plain = cfb8Decrypt(key, Buffer.from(value, 'base64'))
    const text = plain.toString('utf8')
    const unreadable = text.includes('�') || /[\x00-\x08\x0e-\x1f\x7f]/.test(text) // eslint-disable-line no-control-regex
    return !plain.length || unreadable ? null : text
  } catch {
    return null
  }
}
