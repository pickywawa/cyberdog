// Groups, actions and saved paths shared with a team: saving one with a team moves it there; saving a shared one
// without a team makes a local copy, and the shared one is deleted once the copy is saved (finishAssetMove).
import type { AssetDraft, GroupPatch } from '@shared/servers/types'
import type { AssetKind } from '../../../core/extension'
import type { CloudAsset } from '../cloud/cloud-account'
import type { Workspace } from './workspace-state'

/** a draft moving out of a team keeps where it came from until its local copy is saved */
type MovingDraft = AssetDraft & { _cloudSource?: CloudAsset; script?: unknown; path?: unknown; serverId?: unknown }

/** what a team keeps of an asset */
function sharedFields(kind: AssetKind, d: MovingDraft): Record<string, unknown> {
  const name = String(d.name || d.path || '')
    .trim()
    .slice(0, 120)
  if (kind === 'actions') return { name, script: d.script }
  if (kind === 'paths') return { name, path: d.path, serverId: d.serverId || null }
  return { name }
}

export class SharedAssets {
  constructor(private readonly w: Workspace) {}

  of(kind: AssetKind): CloudAsset[] {
    return this.w.sharedAssets.filter(a => a.kind === kind)
  }

  private find(kind: AssetKind, id: unknown): CloudAsset | undefined {
    return this.w.sharedAssets.find(a => a.kind === kind && a.id === id)
  }

  groups(): CloudAsset[] {
    return this.of('groups').map(g => ({ ...g, ...this.w.groupPrefs.get(g.id) }))
  }

  /** the local asset a shared copy replaces */
  private removeLocal(kind: AssetKind, id: string): void {
    const { d } = this.w
    if (kind === 'groups') {
      if (d.servers.some(s => s.group === id)) throw new Error('group_in_use')
      d.groups = d.groups.filter(g => g.id !== id)
      d.saveGroups()
    } else if (kind === 'actions') {
      d.actions = d.actions.filter(a => a.id !== id)
      d.persistActions()
    } else {
      d.savedPaths = d.savedPaths.filter(a => a.id !== id)
      d.writePaths()
    }
  }

  private async saveShared(
    kind: AssetKind,
    d: MovingDraft,
    existing: CloudAsset | undefined,
    teamId: string,
  ): Promise<boolean> {
    if (kind === 'groups' && !existing && d.id && this.w.d.servers.some(s => s.group === d.id))
      throw new Error('group_in_use')
    await this.w.cloud.saveAsset({ kind, teamId, id: existing?.id, ...sharedFields(kind, d) })
    if (!existing && d.id) this.removeLocal(kind, d.id)
    return true
  }

  /** true when the asset was saved with a team; false: the core saves it locally */
  async route(kind: AssetKind, draft: AssetDraft): Promise<boolean> {
    const d = draft as MovingDraft
    const existing = this.find(kind, d.id)
    const destination = d.teamId === undefined ? existing?.teamId : d.teamId
    if (destination) return this.saveShared(kind, d, existing, destination)
    if (existing) {
      if (kind === 'groups' && this.w.cloudServers.some(s => s.group === existing.id)) throw new Error('group_in_use')
      d._cloudSource = existing
      d.id = undefined
    }
    return false
  }

  /** the local copy is saved: the shared asset it came from is deleted */
  async finishMove(draft: AssetDraft): Promise<void> {
    const source = (draft as MovingDraft)._cloudSource
    if (!source) return
    try {
      await this.w.cloud.action('asset_delete', { id: source.id, teamId: source.teamId })
    } catch {
      throw new Error(this.w.d.t('space.local_copy_kept'))
    }
  }

  async delete(kind: AssetKind, id: string): Promise<boolean> {
    const asset = this.find(kind, id)
    if (!asset) return false
    await this.w.cloud.action('asset_delete', { id, teamId: asset.teamId })
    return true
  }

  /** the user's own view of a shared group */
  updateGroup(id: string, patch: GroupPatch): boolean {
    if (!this.find('groups', id)) return false
    const prefs = this.w.groupPrefs.get(id) || {}
    for (const k of ['collapsed', 'favorite'] as const) if (k in patch) prefs[k] = !!patch[k]
    this.w.groupPrefs.set(id, prefs)
    return true
  }

  /** a shared action runs only as its team (or the personal space) saved it */
  async resolveAction(script: Record<string, unknown>, server: { teamId?: string } | undefined): Promise<string> {
    const { cloud } = this.w
    const asset = (await cloud.getAsset(String(script.id))) as CloudAsset
    const allowed = asset.teamId === cloud.state().personalSpaceId || asset.teamId === server?.teamId
    if (asset.kind !== 'actions' || !allowed) throw new Error('access_denied')
    if (asset.script !== script.expectedScript) throw new Error('script_changed')
    return asset.script as string
  }
}
