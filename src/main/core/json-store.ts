// Saved items: one JSON file per item in a folder (servers/, actions/), or a whole list in one file.
import fs from 'node:fs'
import path from 'node:path'

interface Ordered {
  id: string
  order?: number
}

/** A folder holding one <id>.json file per item, read back in their saved order. */
export class ItemFolder<T extends Ordered> {
  constructor(private readonly dir: () => string) {}

  load(): T[] {
    const dir = this.dir()
    if (!fs.existsSync(dir)) return []
    const items: T[] = []
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
      try {
        items.push(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as T)
      } catch {
        // an unreadable item is skipped, never deleted
      }
    }
    return items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  }

  /** Writes every item (with its position) and removes the files of items that are gone. */
  save(items: T[]): void {
    const dir = this.dir()
    fs.mkdirSync(dir, { recursive: true })
    const keep = new Set(items.map(item => item.id + '.json'))
    for (const file of fs.readdirSync(dir))
      if (file.endsWith('.json') && !keep.has(file)) fs.rmSync(path.join(dir, file))
    items.forEach((item, order) =>
      fs.writeFileSync(path.join(dir, item.id + '.json'), JSON.stringify({ ...item, order }, null, 2), { mode: 0o600 }),
    )
  }
}

/** A whole list in one JSON file; an unreadable file reads as an empty list. */
export class JsonFile<T> {
  constructor(private readonly file: () => string) {}

  read(fallback: T): T {
    try {
      return JSON.parse(fs.readFileSync(this.file(), 'utf8')) as T
    } catch {
      return fallback
    }
  }

  write(value: T, mode?: number): void {
    fs.writeFileSync(this.file(), JSON.stringify(value, null, 2), mode === undefined ? undefined : { mode })
  }
}
