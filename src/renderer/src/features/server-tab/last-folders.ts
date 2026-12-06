// The last folder seen on each server, on this computer: a server opened again comes back there.
const KEY = 'cyberdog.lastFolders'
/** the most recent servers kept */
const LIMIT = 300

function read(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

export const lastFolder = (serverId: string): string | null => read()[serverId] ?? null

export function rememberFolder(serverId: string, path: string): void {
  if (!serverId || !path) return
  try {
    // the server goes last: the most recent are kept
    const others = Object.entries(read()).filter(([id]) => id !== serverId)
    const kept = [...others, [serverId, path]].slice(-LIMIT)
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    // a full storage only forgets the folder
  }
}
