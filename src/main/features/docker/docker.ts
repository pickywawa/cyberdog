// Readable summaries of `docker inspect` (an image or a container). Pure: testable without Docker.

export type SummaryRow = [string, string | string[]]

/* eslint-disable @typescript-eslint/no-explicit-any -- the JSON of docker inspect, read field by field */
type Inspect = Record<string, any>

export function human(bytes: number): string {
  let n = bytes
  let i = 0
  while (n >= 1024 && i < 4) {
    n /= 1024
    i++
  }
  return (i ? n.toFixed(1) : n) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][i]
}

const keys = (o: object | null | undefined): string[] => Object.keys(o || {})

class Rows {
  readonly list: SummaryRow[] = []

  /** the empty values are left out */
  add(label: string, value: unknown): void {
    if (value == null || value === '' || (Array.isArray(value) && !value.length)) return
    this.list.push([label, value as string | string[]])
  }
}

function image(j: Inspect, rows: Rows): void {
  rows.add(
    'Id',
    String(j.Id || '')
      .replace('sha256:', '')
      .slice(0, 12),
  )
  rows.add('Tags', j.RepoTags)
  rows.add('Created', j.Created)
  rows.add('Size', typeof j.Size === 'number' ? human(j.Size) : '')
  rows.add('Platform', [j.Os, j.Architecture].filter(Boolean).join('/'))
  rows.add('Layers', j.RootFS?.Layers?.length ? String(j.RootFS.Layers.length) : '')
}

const binding = (b: { HostIp?: string; HostPort?: string }): string => `${b.HostIp || '0.0.0.0'}:${b.HostPort}`

function ports(j: Inspect): string[] {
  const all = j.NetworkSettings?.Ports || {}
  return keys(all).map(port => `${port} → ${(all[port] || []).map(binding).join(', ') || '—'}`)
}

/** "0001-01-01…" for a container never started */
const startedAt = (j: Inspect): string => {
  const started: string = j.State?.StartedAt || ''
  return started.startsWith('0001') ? '' : started
}

function container(j: Inspect, rows: Rows): void {
  const networks = j.NetworkSettings?.Networks || {}
  rows.add('Name', String(j.Name || '').replace(/^\//, ''))
  rows.add('Image', j.Config?.Image)
  rows.add('State', j.State?.Status)
  rows.add('Created', j.Created)
  rows.add('Started', startedAt(j))
  rows.add('Restart policy', j.HostConfig?.RestartPolicy?.Name)
  rows.add('Restarts', j.RestartCount ? String(j.RestartCount) : '')
  rows.add('Ports', ports(j))
  rows.add(
    'Mounts',
    (j.Mounts || []).map((m: Inspect) => `${m.Source} → ${m.Destination}${m.RW === false ? ' (ro)' : ''}`),
  )
  rows.add(
    'Networks',
    keys(networks).map(n => `${n}: ${networks[n].IPAddress || '—'}`),
  )
}

/** [[label, value | values], ...] without the empty fields */
export function summarize(kind: 'image' | 'container' | string, raw: unknown): SummaryRow[] {
  const j: Inspect = (Array.isArray(raw) ? raw[0] : raw) || {}
  const cfg: Inspect = j.Config || {}
  const rows = new Rows()
  if (kind === 'image') image(j, rows)
  else container(j, rows)
  rows.add('Entrypoint', cfg.Entrypoint)
  rows.add('Cmd', cfg.Cmd)
  rows.add('Working dir', cfg.WorkingDir)
  rows.add('User', cfg.User)
  if (kind === 'image') rows.add('Exposed ports', keys(cfg.ExposedPorts))
  rows.add('Env', cfg.Env)
  rows.add(
    'Labels',
    keys(cfg.Labels).map(k => `${k}=${cfg.Labels[k]}`),
  )
  return rows.list
}
