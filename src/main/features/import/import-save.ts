// Saving the servers chosen in an import summary, in their groups, with their passwords and their jump hosts.
// A jump host already saved is reused when it already goes through the jump before it (or directly, for the first
// one); a missing one is created with that route. A saved one with another route is never changed.
import type { ImportDraft, Normalized } from './import-entry'

export interface SavedServer {
  id: string
  name: string
  type?: string
  host?: string
  port?: number
  user?: string
  teamId?: string
  networkAccess?: { mode?: string; bastionId?: string }
}

interface SaveDeps {
  groupByName(name: string): { id: string } | undefined
  addGroup(name: string): { id: string }
  saveServer(draft: ImportDraft): unknown
}

type Existing = (entry: Normalized) => SavedServer | undefined

const routeOf = (server: SavedServer | undefined): string | null =>
  server?.networkAccess?.mode === 'bastion' ? (server.networkAccess.bastionId ?? null) : null

const throughBastion = (bastionId: string) => ({ networkAccess: { version: 1, mode: 'bastion', bastionId } })

/** the saved jump hosts must already form the chain, up to the first one that is missing */
function checkHops(jumps: Normalized[], existing: Existing): void {
  let previous: string | null = null
  let creating = false
  for (const hop of jumps) {
    const saved = existing(hop)
    if (saved && (creating || routeOf(saved) !== previous)) throw new Error('imp.route_conflict')
    if (!saved) creating = true
    previous = saved?.id ?? null
  }
}

/** the draft of a server: its ID when it exists, its group, how it signs in */
function draftOf(entry: Normalized, saved: SavedServer | undefined, deps: SaveDeps): ImportDraft {
  const draft: ImportDraft = { ...entry.data }
  if (saved) draft.id = saved.id
  if (entry.group) draft.group = (deps.groupByName(entry.group) ?? deps.addGroup(entry.group)).id
  if (entry.pass) {
    draft.pass = entry.pass
    if (!draft.key) draft.authMode = 'password'
  } else if (draft.key) draft.authMode = 'key'
  return draft
}

const isDirect = (server: SavedServer | undefined): boolean =>
  !server?.networkAccess || server.networkAccess.mode === 'direct'

/** one import: what it saved, and what failed */
class ImportSave {
  added = 0
  updated = 0
  passwords = 0
  bastions = 0
  readonly failed: Array<{ name: string; error: string }> = []

  constructor(
    private readonly deps: SaveDeps,
    private readonly existing: Existing,
  ) {}

  async server(entry: Normalized): Promise<void> {
    const saved = this.existing(entry)
    const draft = draftOf(entry, saved, this.deps)
    try {
      if (entry.jumps && isDirect(saved))
        draft.networkAccess = throughBastion(await this.route(entry.jumps)).networkAccess
      await this.deps.saveServer(draft)
      if (saved) this.updated++
      else this.added++
      if (entry.pass) this.passwords++
    } catch (error) {
      this.failed.push({ name: draft.name, error: (error as Error).message })
    }
  }

  /** the last jump host of the chain, each one saved first */
  private async route(jumps: Normalized[]): Promise<string> {
    checkHops(jumps, this.existing)
    let previous: string | null = null
    for (const hop of jumps) previous = await this.hop(hop, previous)
    return previous as string
  }

  private async hop(hop: Normalized, previous: string | null): Promise<string> {
    const saved = this.existing(hop)
    if (saved) return saved.id
    const authMode = hop.data.key ? 'key' : 'password'
    await this.deps.saveServer({ ...hop.data, authMode, ...(previous ? throughBastion(previous) : {}) })
    this.bastions++
    const made = this.existing(hop)
    if (!made) throw new Error('bastion.missing')
    return made.id
  }
}

export async function saveImport(deps: SaveDeps, entries: Normalized[], existing: Existing) {
  const save = new ImportSave(deps, existing)
  for (const entry of entries) await save.server(entry)
  const { added, updated, passwords, bastions, failed } = save
  return { added, updated, passwords, bastions, failed }
}
