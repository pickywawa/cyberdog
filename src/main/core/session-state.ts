// The tabs reopened at launch: references to configured servers, never credentials or terminal contents.

export interface SessionTab {
  serverId: string
  terminal: boolean
  /** the folder of each explorer of the tab (two when split), absolute paths only */
  paths: string[]
}

const MAX_TABS = 50
const isFolder = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('/') && value.length <= 4096 && !value.includes('\0')

/** the saved tabs whose server still exists, with only the fields kept */
export function normalizeSession(items: unknown, servers: ReadonlyArray<{ id: string }>): SessionTab[] {
  if (!Array.isArray(items)) return []
  const allowed = new Set(servers.map(server => server.id))
  return items
    .slice(0, MAX_TABS)
    .filter((item): item is Record<string, unknown> => !!item && allowed.has(item.serverId))
    .map(item => ({
      serverId: item.serverId as string,
      terminal: item.terminal === true,
      paths: Array.isArray(item.paths) ? item.paths.filter(isFolder).slice(0, 2) : [],
    }))
}
