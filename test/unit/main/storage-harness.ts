// Helpers of the storage scenarios: the SFTP-like facades are called with Node callbacks, the fake servers listen on
// a free loopback port.
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'

/** Calls a callback method of a facade as a promise: call(storage, 'readdir', '/'). */
export const call = (target: unknown, method: string, ...args: unknown[]): Promise<any> =>
  new Promise((resolve, reject) =>
    (target as Record<string, (...a: unknown[]) => void>)[method]!(...args, (error: Error | null, value: unknown) =>
      error ? reject(error) : resolve(value),
    ),
  )

/** Listens on a free loopback port; resolves to it. */
export const listen = (server: Server): Promise<number> =>
  new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)))

/** Closes a fake server and its connections. */
export function stop(...servers: Server[]): void {
  for (const server of servers) {
    server.closeAllConnections()
    server.close()
  }
}

/** The body of a request. */
export const bodyOf = (req: NodeJS.ReadableStream): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(chunk as Buffer))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
