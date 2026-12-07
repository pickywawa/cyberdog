// The release package downloaded by hand (editions that cannot replace themselves): into the Downloads folder, its
// checksum verified. Chromium networking follows the system proxy, including enterprise PAC/WPAD.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Net } from 'electron'
import type { UpdateAsset } from './update-version'

const TIMEOUT = 30 * 60 * 1000

/** writes the body to `file`; its sha256 */
async function save(body: ReadableStream<Uint8Array>, file: string, total: number, progress: (n: number) => void) {
  const output = fs.openSync(file, 'w', 0o600)
  const hash = crypto.createHash('sha256')
  const reader = body.getReader()
  let received = 0
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      hash.update(chunk.value)
      received += chunk.value.length
      fs.writeSync(output, chunk.value)
      progress(total ? Math.floor((received * 100) / total) : 0)
    }
  } finally {
    fs.closeSync(output)
  }
  return hash.digest('hex')
}

/** the path of the downloaded package */
export async function downloadAsset(
  net: Pick<Net, 'fetch'>,
  asset: UpdateAsset,
  dir: string,
  progress: (percent: number) => void,
): Promise<string> {
  const target = path.join(dir, asset.name)
  const temporary = target + '.download'
  try {
    const response = await net.fetch(asset.url, {
      headers: { Accept: 'application/octet-stream', 'User-Agent': 'Cyberdog' },
      signal: AbortSignal.timeout(TIMEOUT),
    })
    if (!response.ok || !response.body) throw new Error(`GitHub returned HTTP ${response.status}`)
    const total = Number(response.headers.get('content-length')) || 0
    const digest = await save(response.body, temporary, total, progress)
    if (asset.digest && digest !== asset.digest) throw new Error('The downloaded update checksum is invalid.')
    fs.rmSync(target, { force: true })
    fs.renameSync(temporary, target)
    return target
  } catch (error) {
    fs.rmSync(temporary, { force: true })
    throw error
  }
}
