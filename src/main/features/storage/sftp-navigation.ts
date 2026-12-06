// The folder an SFTP explorer opens for a path typed by the user: ~ expanded, links resolved, and a file opens its
// folder with the file selected.
import { posix } from 'node:path'
import type { SFTPWrapper, Stats } from 'ssh2'

/** what the navigation calls: an SFTP session, or a back-end that answers the same way */
export type Navigable = Pick<SFTPWrapper, 'realpath' | 'stat'>

export interface ResolvedDirectory {
  path: string
  /** the file the path named, selected in its folder */
  selected: string | null
}

const realpath = (sftp: Navigable, target: string): Promise<string> =>
  new Promise((resolve, reject) => sftp.realpath(target, (error, found) => (error ? reject(error) : resolve(found))))

const stat = (sftp: Navigable, target: string): Promise<Stats> =>
  new Promise((resolve, reject) => sftp.stat(target, (error, found) => (error ? reject(error) : resolve(found))))

/** ~ and ~/… from the home folder, looked up only when the path uses it */
async function expandHome(sftp: Navigable, input: string): Promise<string> {
  if (input !== '~' && !input.startsWith('~/')) return input
  const home = await realpath(sftp, '.')
  return input === '~' ? home : posix.join(home, input.slice(2))
}

/** `known`: the caller already listed this folder (a row, '..', back, refresh): no round trip to the server */
export async function resolveDirectory(sftp: Navigable, input: string, known = false): Promise<ResolvedDirectory> {
  if (known && input.startsWith('/')) return { path: posix.normalize(input), selected: null }
  const target = await realpath(sftp, await expandHome(sftp, input))
  if ((await stat(sftp, target)).isDirectory()) return { path: target, selected: null }
  return { path: posix.dirname(target), selected: posix.basename(target) }
}
