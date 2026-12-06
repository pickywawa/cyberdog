// The built-in editor. Text is decoded and encoded again in the file's own encoding (editor-files.js): saving never
// changes the bytes of what was not edited. The date seen when opening protects against overwriting a file changed
// meanwhile.
import fs from 'node:fs'
import { posix } from 'node:path'
import type { EditorReadResult, EditorWriteResult } from '@shared/files/types'
import configProfiles from '../../../shared/editor/config-profiles'
import editorFiles from '../../../shared/editor/editor-files'
import type { AppContext } from '../../core/app-context'
import type { FileAccess } from '../../core/connections'
import { handle } from '../../core/ipc'
import paths from '../../core/paths'
import { sudoOf } from '../../core/privilege'
import { asRoot, call, exec, quote } from '../../core/shell'
import { stat } from '../files/sftp'

const secondsOf = (time: number | Date): number => Math.floor((typeof time === 'number' ? time : +time / 1000) || 0)

/** Reads at most MAX_SIZE bytes: a file that grew meanwhile is refused. */
function readCapped(files: FileAccess, path: string): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  return new Promise((resolve, reject) => {
    const stream = files.createReadStream(path)
    const done = () => resolve(Buffer.concat(chunks))
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > editorFiles.MAX_SIZE) stream.destroy(new Error('too_big'))
      else chunks.push(chunk)
    })
    stream.on('end', done)
    stream.on('close', done)
    stream.on('error', reject)
  })
}

async function read(files: FileAccess, path: string): Promise<EditorReadResult> {
  const st = await stat(files, path)
  if (st.isDirectory()) return { error: 'directory' }
  if (st.size > editorFiles.MAX_SIZE) return { error: 'too_big', size: st.size }
  const file = editorFiles.decode(await readCapped(files, path))
  if (file.binary) return { error: 'binary' }
  return { ...file, mtime: secondsOf(st.mtime), size: st.size } as EditorReadResult
}

function encode(ctx: AppContext, text: string, encoding: string): Buffer {
  try {
    return editorFiles.encode(String(text), encoding)
  } catch (error) {
    const failure = error as Error & { code?: string; char?: string }
    if (failure.code !== 'unencodable') throw error
    const known = (editorFiles.ENCODINGS as string[]).includes(encoding)
    throw new Error(ctx.t('editor.unencodable', { char: failure.char, encoding: known ? encoding : '?' }), {
      cause: error,
    })
  }
}

interface WriteRequest {
  path: string
  text: string
  encoding: string
  seen: number
  force?: boolean
}

/** { mtime } once written, or { conflict: true } when the file changed since `seen` and `force` is not set. */
async function write(ctx: AppContext, connId: string, request: WriteRequest): Promise<EditorWriteResult> {
  const files = ctx.connections.files(connId)
  const { path, seen } = request
  const bytes = encode(ctx, request.text, request.encoding)
  if (!request.force) {
    const now = await stat(files, path).catch(() => null)
    if (now && seen && secondsOf(now.mtime) !== seen) return { conflict: true }
  }
  await call(files, 'writeFile', path, bytes)
  const after = await stat(files, path)
  ctx.window.send('sftp:changed', connId, posix.dirname(path), posix.basename(path))
  return { mtime: secondsOf(after.mtime), size: after.size }
}

/** Monaco's web workers: their file names carry a hash that changes with each version. */
function monacoWorkers() {
  const files = fs.readdirSync(paths.nodeModule('monaco-editor', 'min', 'vs', 'assets'))
  const pick = (prefix: string) => files.find(f => f.startsWith(prefix + '-') && f.endsWith('.js'))
  return {
    editor: pick('editor.worker'),
    json: pick('json.worker'),
    css: pick('css.worker'),
    html: pick('html.worker'),
    ts: pick('ts.worker'),
  }
}

export function registerEditor(ctx: AppContext): void {
  const { connections } = ctx
  handle('editor:read', (connId, path) => read(connections.files(connId), path))
  // eslint-disable-next-line max-params -- the signature of the IPC contract
  handle('editor:write', (connId, path, text, encoding, seen, force) =>
    write(ctx, connId, { path, text, encoding, seen, force }),
  )
  // check / apply a known configuration file on its server (config-profiles.js builds the command from the path)
  handle('editor:config', async (connId, path, profileId, action) => {
    const spec = configProfiles.command(path, profileId, action)
    if (!spec) throw new Error('invalid')
    const connection = connections.shell(connId)
    const run = `sh -c ${quote(spec.cmd)}`
    const sudo = spec.sudo ? sudoOf(connection) : undefined
    const result = await exec(connection.client, sudo ? asRoot(run, sudo) : run, {
      input: sudo?.input,
      timeout: action === 'up' ? 600000 : 120000,
    })
    return { code: result.code, out: result.out }
  })
  handle('editor:workers', monacoWorkers)
}
