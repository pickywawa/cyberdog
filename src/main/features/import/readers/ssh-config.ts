// The OpenSSH config (~/.ssh/config, which VS Code Remote-SSH reads too): one server per Host alias, with its jump
// hosts (ProxyJump, or the classic ProxyCommand ssh -W %h:%p).
import { checkSize, type Entry, type Jump } from './common'

interface Block {
  patterns: string[]
  values: Array<[string, string]>
}

type Values = Record<string, string>

const MAX_DEPTH = 8

/** the Host blocks in order; the lines before the first one apply to every host */
function blocksOf(text: string): Block[] {
  let current: Block = { patterns: ['*'], values: [] }
  const blocks = [current]
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim()
    const found = line && !line.startsWith('#') ? line.match(/^(\S+?)\s*(?:=\s*|\s+)(.*)$/) : null
    if (!found) continue
    const key = (found[1] as string).toLowerCase()
    const value = (found[2] as string).replace(/^"(.*)"$/, '$1')
    if (key === 'host' || key === 'match') {
      current = { patterns: key === 'host' ? value.split(/\s+/) : [], values: [] }
      blocks.push(current)
    } else current.values.push([key, value])
  }
  return blocks
}

const glob = (pattern: string): RegExp =>
  new RegExp(
    '^' +
      pattern
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\?/g, '.') +
      '$',
    'i',
  )

/** a block applies when one of its patterns matches and none of its !patterns does */
function matches(block: Block, alias: string): boolean {
  if (block.patterns.some(pattern => pattern.startsWith('!') && glob(pattern.slice(1)).test(alias))) return false
  return block.patterns.some(pattern => !pattern.startsWith('!') && glob(pattern).test(alias))
}

/** the words after ssh in a ProxyCommand, without -W and the flags that change nothing */
function proxyWords(words: string[]): string[] {
  const rest: string[] = []
  for (let i = 1; i < words.length; i++) {
    const word = words[i] as string
    if (word === '-W') i++
    else if (/^-[pl]$/.test(word)) rest.push(word, words[++i] as string)
    else if (!/^-[qvTCAa]+$/.test(word)) rest.push(word)
  }
  return rest
}

/** ProxyCommand ssh [-q] [-l user] [-p port] -W %h:%p jump -> "user@jump:port" */
function proxyCommandJump(command: string): string | null {
  const words = command.trim().split(/\s+/)
  const target = words[words.indexOf('-W') + 1] ?? ''
  if (!/^(\S*\/)?ssh$/.test(words[0] ?? '') || !words.includes('-W') || !/^%h:%p$|^\[%h\]:%p$/.test(target)) return null
  const rest = proxyWords(words)
  const hosts = rest.filter((word, i) => !word.startsWith('-') && !/^-[pl]$/.test(rest[i - 1] ?? ''))
  if (hosts.length !== 1) return null
  const user = rest.includes('-l') ? rest[rest.indexOf('-l') + 1] + '@' : ''
  const port = rest.includes('-p') ? ':' + rest[rest.indexOf('-p') + 1] : ''
  return user + hosts[0] + port
}

/** ProxyJump a,b,c (in dialing order), or the jump host of a ProxyCommand */
function jumpSpecs(values: Values): string[] | undefined {
  if (values.proxyjump && values.proxyjump.toLowerCase() !== 'none') return values.proxyjump.split(',')
  const jump = values.proxycommand ? proxyCommandJump(values.proxycommand) : null
  return jump ? [jump] : undefined
}

/** the hosts of one config file, each with the settings of the blocks that match it */
class SshConfig {
  readonly aliases: string[]
  private readonly blocks: Block[]

  constructor(
    text: string,
    private readonly localUser: string,
  ) {
    this.blocks = blocksOf(text)
    const named = this.blocks.flatMap(block => block.patterns).filter(pattern => pattern && !/[*?!]/.test(pattern))
    this.aliases = [...new Set(named)]
  }

  /** the first value wins, as in ssh */
  values(alias: string): Values {
    const values: Values = {}
    for (const block of this.blocks.filter(found => matches(found, alias)))
      for (const [key, value] of block.values) values[key] ??= value
    return values
  }

  endpoint(alias: string, values: Values = this.values(alias)) {
    return {
      host: (values.hostname || alias).replace(/%h/g, alias),
      port: Number(values.port) || 22,
      user: values.user || this.localUser,
      key: values.identityfile || undefined,
    }
  }

  alias(host: string): string | undefined {
    return this.aliases.find(alias => alias.toLowerCase() === host.toLowerCase())
  }

  /** [user@]host[:port] or ssh://[user@]host[:port]; a Host alias of this file brings its own settings */
  jump(spec: string): Jump | null {
    const found = String(spec)
      .trim()
      .replace(/^ssh:\/\//i, '')
      .match(/^(?:([^@\s]+)@)?(\[[^\]]+\]|[^:@\s]+)(?::(\d+))?$/)
    if (!found) return null
    const [, user, rawHost = '', port] = found
    const host = rawHost.replace(/^\[|\]$/g, '')
    const known = this.alias(host)
    const base: Jump = known
      ? { name: known, ...this.endpoint(known) }
      : { name: host, host, port: 22, user: this.localUser }
    return { ...base, ...(user ? { user } : {}), ...(port ? { port: Number(port) } : {}) }
  }

  /** as OpenSSH does, the first jump host is reached with its own settings, its own ProxyJump included; null when a
   * jump cannot be read or the chain loops */
  route(alias: string, depth = 0): Jump[] | null {
    const specs = jumpSpecs(this.values(alias))
    if (!specs) return []
    const jumps = specs.map(spec => this.jump(spec))
    if (!jumps.every(jump => jump !== null) || depth > MAX_DEPTH) return null
    const first = this.alias((jumps[0] as Jump).name)
    const before = first && first.toLowerCase() !== alias.toLowerCase() ? this.route(first, depth + 1) : []
    return before ? [...before, ...jumps] : null
  }
}

export function sshConfig(text: string, { localUser = '' }: { localUser?: string } = {}): Entry[] {
  checkSize(text)
  const config = new SshConfig(text, localUser)
  return config.aliases.map(alias => {
    const route = config.route(alias)
    return {
      name: alias,
      type: 'ssh',
      ...config.endpoint(alias),
      pw: 'none',
      ...(route?.length ? { jumps: route } : {}),
    }
  })
}
