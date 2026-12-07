// The private keys of this computer: one read and checked, those of the usual folders listed, and a copy kept inside
// the sandboxed app's container (it loses access to the files the user picked after a relaunch).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { utils } from 'ssh2'
import type { PrivateKeyInfo } from '@shared/ops/types'

export interface PrivateKey {
  text: string
  info: PrivateKeyInfo & { name: string; type: string; encrypted: boolean }
}

const PEM_HEADER = /^-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----/m
const KEY_FOLDERS = ['.ssh', '.ssh/cyberdog', '.ssh/keys', '.shh', '.config/ssh', '.config/ssh/keys', '.putty']

function invalid(): never {
  throw new Error('invalid_ssh_key')
}

/** a private key file: an absolute path to a small file ssh2 reads (or a passphrase-protected key) */
export function readPrivateKey(file: unknown): PrivateKey {
  if (typeof file !== 'string' || !path.isAbsolute(file) || file.includes('\0')) invalid()
  const stat = fs.statSync(file)
  if (!stat.isFile() || stat.size > 65536) invalid()
  const text = fs.readFileSync(file, 'utf8')
  const { type, encrypted } = keyKind(text)
  return { text, info: { path: file, name: path.basename(file), type, encrypted } }
}

/** a private key ssh2 reads, or one it cannot read only because a passphrase protects it */
function keyKind(text: string): { type: string; encrypted: boolean } {
  const parsed = utils.parseKey(text)
  if (parsed instanceof Error) {
    if (!/encrypted|passphrase/i.test(parsed.message) || !PEM_HEADER.test(text)) invalid()
    return { type: 'SSH', encrypted: true }
  }
  if (Array.isArray(parsed) || !parsed.isPrivateKey()) invalid()
  return { type: parsed.type, encrypted: false }
}

/** the files of a folder (at most 200), by their real path */
function filesOf(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .slice(0, 200)
      .map(name => path.join(dir, name))
  } catch {
    return []
  }
}

/** a path of the home folder as people write it: ~/.ssh/id_ed25519 */
export function homeLabel(file: string, home: string): string {
  const inside = path.relative(home, file)
  return inside && !inside.startsWith('..') && !path.isAbsolute(inside) ? path.join('~', inside) : file
}

const realHome = (home: string): string => {
  try {
    return fs.realpathSync(home)
  } catch {
    return home
  }
}

/** the private keys of the usual folders (and the extra ones), each file once, by path, with the label to show */
export function listPrivateKeys(home: string = os.homedir(), extra: string[] = []): PrivateKey['info'][] {
  const seen = new Set<string>()
  const items: PrivateKey['info'][] = []
  const realHomePath = realHome(home)
  for (const file of [...KEY_FOLDERS.map(dir => path.join(home, dir)), ...extra].flatMap(filesOf)) {
    try {
      const real = fs.realpathSync(file)
      if (seen.has(real)) continue
      seen.add(real)
      items.push({ ...readPrivateKey(real).info, label: homeLabel(real, realHomePath) })
    } catch {
      // not a key
    }
  }
  return items.sort((a, b) => a.path.localeCompare(b.path))
}

/** a private copy of the key in the container's folder (name-2, name-3… when another key has the name) */
export function copyIntoContainer(file: string, dir: string): PrivateKey {
  const { text } = readPrivateKey(file)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const base = path.basename(file).replace(/[^\w.@-]/g, '_') || 'key'
  let target = path.join(dir, base)
  for (let i = 2; fs.existsSync(target) && fs.readFileSync(target, 'utf8') !== text; i++)
    target = path.join(dir, `${base}-${i}`)
  fs.writeFileSync(target, text, { mode: 0o600 })
  return readPrivateKey(target)
}
