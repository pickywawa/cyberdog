// Archives: which files are, the command that extracts them on the server, and the one that creates them.

type Quote = (value: string) => string

export interface ArchiveKind {
  id: string
  tool: string
  /** the suffixes recognized */
  ext: string[]
  /** a single compressed file (.gz), not a folder archive */
  single?: boolean
  cmd(file: string, target: string, out: string): string
}

const KINDS: ArchiveKind[] = [
  {
    id: 'tar',
    tool: 'tar',
    ext: ['.tar.gz', '.tar.bz2', '.tar.xz', '.tar.zst', '.tgz', '.tbz2', '.tbz', '.txz', '.tzst', '.tar'],
    cmd: (f, t) => `tar -xf ${f} -C ${t}`,
  },
  { id: 'zip', tool: 'unzip', ext: ['.zip', '.jar', '.war'], cmd: (f, t) => `unzip -o -q ${f} -d ${t}` },
  { id: '7z', tool: '7z', ext: ['.7z'], cmd: (f, t) => `7z x -y ${f} -o${t}` },
  { id: 'rar', tool: 'unrar', ext: ['.rar'], cmd: (f, t) => `unrar x -y ${f} ${t}/` },
  { id: 'gz', tool: 'gzip', single: true, ext: ['.gz'], cmd: (f, _t, out) => `gzip -dc ${f} > ${out}` },
  { id: 'bz2', tool: 'bzip2', single: true, ext: ['.bz2'], cmd: (f, _t, out) => `bzip2 -dc ${f} > ${out}` },
  { id: 'xz', tool: 'xz', single: true, ext: ['.xz'], cmd: (f, _t, out) => `xz -dc ${f} > ${out}` },
]

function match(name: string): { kind: ArchiveKind; ext: string } | null {
  const lower = name.toLowerCase()
  for (const kind of KINDS) {
    const ext = kind.ext.find(e => lower.endsWith(e) && lower.length > e.length)
    if (ext) return { kind, ext }
  }
  return null
}

export const kind = (name: string): ArchiveKind | null => match(name)?.kind ?? null

/** the folder it extracts to: the name of the archive without its extension */
export function folderName(name: string): string {
  const found = match(name)
  return found ? name.slice(0, name.length - found.ext.length) : name
}

const requireTool = (tool: string): string =>
  `command -v ${tool} >/dev/null 2>&1 || { echo "MISSING:${tool}"; exit 127; }`

/** the extraction of `file` into `target` (absolute remote paths), quoted with `q` */
export function command(name: string, file: string, target: string, q: Quote): string | null {
  const found = match(name)
  if (!found) return null
  const { kind: k } = found
  const out = k.single ? q(`${target}/${folderName(name)}`) : ''
  return `${requireTool(k.tool)}\nmkdir -p ${q(target)} && ${k.cmd(q(file), q(target), out)}`
}

const FORMATS: Record<string, { tool: string; cmd(out: string, items: string): string }> = {
  'tar.gz': { tool: 'tar', cmd: (out, items) => `tar -czf ${out} ${items}` },
  zip: { tool: 'zip', cmd: (out, items) => `zip -r -q -y ${out} ${items}` },
}

export const formats = Object.keys(FORMATS)

export const archiveName = (names: string[], format: string): string =>
  `${names.length === 1 ? names[0] : 'archive'}.${format}`

export interface NewArchive {
  format: string
  /** the folder of the items, where the archive is written */
  dir: string
  names: string[]
  /** the name of the archive */
  out: string
}

/** an archive of items of a folder; it never replaces a file */
export function createCommand({ format, dir, names, out }: NewArchive, q: Quote): string | null {
  const spec = FORMATS[format]
  if (!spec || !names.length) return null
  // ./ first: a name starting with "-" is never read as an option
  const items = names.map(name => q('./' + name)).join(' ')
  return [
    requireTool(spec.tool),
    `cd ${q(dir)} || exit 1`,
    `[ -e ${q(out)} ] && { echo "EXISTS"; exit 17; }`,
    `${spec.cmd(q(out), items)} || { rc=$?; rm -f ${q(out)}; exit $rc; }`,
  ].join('\n')
}
