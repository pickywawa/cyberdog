// Cyberdog commands in the output of a quick action. A line "cyberdog:<command> <argument>" drives the app once the
// script has run:
//   download /path · open /path · terminal [/path] · refresh · notify text · url https://…
// and a form can ask the user for values, after which the same script runs again with them as variables:
//   title Text                          the form's title
//   select VAR|Label                    a list…
//   option VAR|value|Label              …and its choices (the label defaults to the value)
//   input VAR|Label|default             a text field
//   buttons VAR|Question|Yes=yes|No=no  buttons (Label=value; the label alone is also the value)
// Fields keep the order of the lines; their parts are separated by "|".

const LINE = /^cyberdog:([a-z]+)(?:[ \t]+(.*?))?[ \t]*\r?$/
export const COMMANDS = ['download', 'open', 'terminal', 'refresh', 'notify', 'url'] as const
const FORM = ['title', 'select', 'option', 'input', 'buttons']
export const VAR = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/
const MAX_FIELDS = 20
const MAX_OPTIONS = 500
const MAX_VALUE = 4096
const MAX_COMMANDS = 20

export interface ActionCommand {
  name: (typeof COMMANDS)[number]
  arg: string
}

export interface Choice {
  value: string
  label: string
}

/** a value the script asks for before it runs again */
export type ActionField =
  | { type: 'select'; name: string; label: string; options: Choice[] }
  | { type: 'input'; name: string; label: string; value: string }
  | { type: 'buttons'; name: string; label: string; buttons: Choice[] }

export interface ActionForm {
  title: string
  fields: ActionField[]
}

export interface ParsedOutput {
  /** the output without the form lines */
  output: string
  commands: ActionCommand[]
  form: ActionForm | null
}

const isCommand = (name: string): name is ActionCommand['name'] => (COMMANDS as readonly string[]).includes(name)

/** the fields of the form being read, in the order of their first line */
class FormFields {
  readonly list: ActionField[] = []

  /** the field named so, created by `make` the first time (none beyond MAX_FIELDS) */
  field(name: string, make: () => ActionField): ActionField | undefined {
    let found = this.list.find(field => field.name === name)
    if (!found && this.list.length < MAX_FIELDS) this.list.push((found = make()))
    return found
  }

  select(name: string): Extract<ActionField, { type: 'select' }> | undefined {
    const found = this.field(name, () => ({ name, type: 'select', label: name, options: [] }))
    return found?.type === 'select' ? found : undefined
  }

  /** a line of the form: its variable, then its parts */
  read(kind: string, [name = '', ...parts]: string[]): void {
    if (kind === 'select') {
      const select = this.select(name)
      if (select) select.label = parts[0] || name
    } else if (kind === 'option') this.option(name, parts)
    else if (kind === 'input')
      this.field(name, () => ({
        name,
        type: 'input',
        label: parts[0] || name,
        value: (parts[1] || '').slice(0, MAX_VALUE),
      }))
    else if (kind === 'buttons') this.buttons(name, parts)
  }

  private option(name: string, [value = '', ...label]: string[]): void {
    if (!value || value.length > MAX_VALUE) return
    const select = this.select(name)
    if (select && select.options.length < MAX_OPTIONS) select.options.push({ value, label: label.join('|') || value })
  }

  private buttons(name: string, [question, ...answers]: string[]): void {
    const buttons = answers
      .filter(Boolean)
      .slice(0, 10)
      .map(answer => {
        const equal = answer.indexOf('=')
        return equal > 0
          ? { label: answer.slice(0, equal).trim(), value: answer.slice(equal + 1).trim() }
          : { label: answer, value: answer }
      })
    if (buttons.length) this.field(name, () => ({ name, type: 'buttons', label: question || name, buttons }))
  }

  /** a list without choices is left out */
  usable(): ActionField[] {
    return this.list.filter(field => field.type !== 'select' || field.options.length)
  }
}

function readField(fields: FormFields, kind: string, arg: string): void {
  const parts = arg.split('|').map(part => part.trim())
  if (VAR.test(parts[0] ?? '')) fields.read(kind, parts)
}

/** the output of an action -> what it shows, the commands to run, the form asked */
export function parse(out: unknown): ParsedOutput {
  const kept: string[] = []
  const commands: ActionCommand[] = []
  const fields = new FormFields()
  let title = ''
  for (const line of String(out || '').split('\n')) {
    const [, name = '', arg = ''] = line.match(LINE) ?? []
    if (isCommand(name)) {
      kept.push(line)
      if (commands.length < MAX_COMMANDS) commands.push({ name, arg })
    } else if (name === 'title') title = arg.trim().slice(0, 200)
    else if (FORM.includes(name)) readField(fields, name, arg)
    else kept.push(line)
  }
  const usable = fields.usable()
  return { output: kept.join('\n'), commands, form: usable.length ? { title, fields: usable } : null }
}

const usableAnswer = (entry: [string, unknown]): entry is [string, string] =>
  VAR.test(entry[0]) && typeof entry[1] === 'string' && entry[1].length <= MAX_VALUE && !entry[1].includes('\0')

/** the answers -> shell lines that set them, quoted: export FILE='/var/backups/a b.tgz' */
export function exports(vars: Record<string, unknown> | null | undefined): string {
  return Object.entries(vars || {})
    .filter(usableAnswer)
    .map(([key, value]) => `export ${key}='${value.replace(/'/g, `'\\''`)}'\n`)
    .join('')
}
