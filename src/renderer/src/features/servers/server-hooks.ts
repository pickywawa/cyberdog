// What the server list asks of the other features (open a server, its quick actions, its editor, the workspace).
// Those features fill these hooks when the application starts, so the list does not depend on them.
import type { PublicServer } from '@shared/servers/types'
import type { MenuEntry } from '../../ui/menu/menu'

export interface OpenServerOptions {
  terminal?: boolean
  /** the folder to open (otherwise the last one seen on this server) */
  path?: string | null
  /** a second explorer, at this folder */
  split?: string | null
}

export interface ServerHooks {
  open(server: PublicServer, options?: OpenServerOptions): void
  /** the quick actions of an SSH server, as a submenu */
  quickActions(server: PublicServer): MenuEntry[] | Promise<MenuEntry[]>
  /** the server editor; null for a new server */
  edit(server: PublicServer | null, options?: { duplicate?: boolean }): void | Promise<void>
  /** the changes made to a team server */
  history(server: PublicServer): void
  /** a server pinned from a vault: its pencil, and the entries of its menu */
  editVaultServer(server: PublicServer): void
  vaultEntries(server: PublicServer): MenuEntry[]
  /** the tunnels running for the server */
  activeTunnels(serverId: string): number
  /** how the server is reached (a bastion), shown under its address */
  connectionLabel(server: PublicServer): string
  /** the logo of a secret vault, beside the servers pinned from it */
  vaultLogo(provider: string | undefined): string | undefined
  /** open the server in this computer's file manager, when it can mount it */
  systemEntries(server: PublicServer): MenuEntry[]
}

export const serverHooks: ServerHooks = {
  open: () => {},
  quickActions: () => [],
  edit: () => {},
  history: () => {},
  editVaultServer: () => {},
  vaultEntries: () => [],
  activeTunnels: () => 0,
  connectionLabel: () => '',
  vaultLogo: () => undefined,
  systemEntries: () => [],
}

export function provideServerHooks(hooks: Partial<ServerHooks>): void {
  Object.assign(serverHooks, hooks)
}
