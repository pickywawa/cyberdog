// File operations run as commands on an SSH server: search, extracting and creating archives.
import { posix } from 'node:path'
import type { SearchHit } from '@shared/files/types'
import * as archive from '../../../shared/files/archive'
import type { AppContext } from '../../core/app-context'
import type { CommandClient } from '../../core/shell'
import { handle } from '../../core/ipc'
import { exec, lastLines, quote, type ExecResult } from '../../core/shell'

const MAX_HITS = 40
const ARCHIVE_TIMEOUT = 600000

/** `find` by name, a few seconds at most, without the kernel's pseudo file systems. */
function searchScript(root: string, query: string): string {
  const pattern = '*' + query.replace(/[\\*?[\]]/g, '\\$&') + '*'
  return `T=
command -v timeout >/dev/null 2>&1 && T='timeout 8'
$T find ${quote(root)} \\( -path /proc -o -path /sys -o -path /dev \\) -prune -o -iname ${quote(pattern)} -exec sh -c 'for f; do if [ -d "$f" ]; then echo "d $f"; else echo "f $f"; fi; done' _ {} + 2>/dev/null | head -n 80
`
}

/** Names starting with the query first, then the shortest paths. */
function rankHits(out: string, root: string, query: string): SearchHit[] {
  const lower = query.toLowerCase()
  const startsWith = (hit: SearchHit) => (posix.basename(hit.path).toLowerCase().startsWith(lower) ? 1 : 0)
  return out
    .split('\n')
    .filter(line => /^[df] \//.test(line))
    .map(line => ({ isDir: line[0] === 'd', path: line.slice(2) }))
    .filter(hit => hit.path !== root)
    .sort((a, b) => startsWith(b) - startsWith(a) || a.path.length - b.path.length)
    .slice(0, MAX_HITS)
}

async function search(client: CommandClient, base: string, text: string, scope: string): Promise<SearchHit[]> {
  const query = String(text).trim()
  if (!query) return []
  const root = scope === 'all' ? '/' : base
  const result = await exec(client, 'sh -s', { input: searchScript(root, query), timeout: 12000 })
  return rankHits(result.out, root, query)
}

const plainName = (name: unknown): name is string =>
  typeof name === 'string' && !!name && name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\0')

export function registerServerCommands(ctx: AppContext): void {
  const { connections, t } = ctx
  const failOnMissingTool = (result: ExecResult) => {
    const missing = result.out.match(/MISSING:(\S+)/)
    if (missing) throw new Error(t('err.tool_missing', { tool: missing[1] }))
  }
  const failOnError = (result: ExecResult) => {
    if (result.code !== 0) throw new Error(lastLines(result.out) || `exit ${result.code}`)
  }
  handle('search:find', (connId, base, query, scope) => search(connections.shell(connId).client, base, query, scope))
  handle('sftp:extract', async (connId, file, toFolder) => {
    const { client } = connections.shell(connId)
    const name = posix.basename(file)
    const kind = archive.kind(name)
    if (!kind) throw new Error(t('err.archive_unknown'))
    const dir = posix.dirname(file)
    const target = toFolder && !kind.single ? posix.join(dir, archive.folderName(name)) : dir
    const result = await exec(client, 'sh -s', {
      input: archive.command(name, file, target, quote) ?? undefined,
      timeout: ARCHIVE_TIMEOUT,
    })
    failOnMissingTool(result)
    failOnError(result)
  })
  // eslint-disable-next-line max-params -- the signature of the IPC contract
  handle('sftp:compress', async (connId, dir, names, format, out) => {
    const { client } = connections.shell(connId)
    const valid = Array.isArray(names) && names.length > 0 && names.every(plainName)
    if (typeof dir !== 'string' || !valid || !plainName(out) || !archive.formats.includes(format))
      throw new Error(t('err.archive_unknown'))
    const result = await exec(client, 'sh -s', {
      input: archive.createCommand({ format, dir, names, out }, quote) ?? undefined,
      timeout: ARCHIVE_TIMEOUT,
    })
    failOnMissingTool(result)
    if (result.code === 17 && /EXISTS/.test(result.out)) throw new Error(t('err.archive_exists', { name: out }))
    failOnError(result)
  })
}
