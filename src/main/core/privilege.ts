// sudo on a connected server: the saved password goes on stdin (never on the command line), `sudo -n` otherwise.
import type { Connection } from './connections'
import { decryptSecret } from './secrets'
import { sudoWith, type Sudo } from './shell'

export const sudoOf = (connection: Connection): Sudo =>
  sudoWith(connection.server && decryptSecret(connection.server.pass))
