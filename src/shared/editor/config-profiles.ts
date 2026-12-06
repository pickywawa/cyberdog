// Configuration files the editor knows how to check and apply on the server: nginx, Apache, sshd, HAProxy, Caddy,
// systemd units, Docker Compose and sudoers. Pure: the main process builds the commands from here (never from the
// interface), the interface shows the buttons and turns the checker's output into markers on the edited file.

export const q = (value: string): string => `'${String(value).replace(/'/g, `'\\''`)}'`
const base = (path: string): string => path.slice(path.lastIndexOf('/') + 1)
const dir = (path: string): string => path.slice(0, path.lastIndexOf('/')) || '/'
const UNIT_EXT = /\.(service|timer|socket|path|mount|automount|target)$/

/** the first service manager unit that exists among the names, for distributions that call it differently */
const firstUnit = (names: string[]): string =>
  `u=; for n in ${names.join(' ')}; do [ "$(systemctl show -p LoadState --value "$n" 2>/dev/null)" = loaded ] && { u=$n; break; }; done; [ -n "$u" ] || { echo 'Service not found: ${names.join(', ')}'; exit 1; }`
const service = (names: string[], verb: string): string => `${firstUnit(names)}; systemctl ${verb} "$u"`
const status = (names: string[]): string => `${firstUnit(names)}; echo "$u $(systemctl is-active "$u" 2>/dev/null)"`
/** the first existing binary among the candidates (some are outside a non-root PATH) */
const bin = (names: string[]): string =>
  `b=; for n in ${names.join(' ')}; do command -v "$n" >/dev/null 2>&1 && { b=$n; break; }; [ -x "$n" ] && { b=$n; break; }; done; [ -n "$b" ] || { echo 'Not installed: ${names.map(base).join(', ')}'; exit 127; }`
const compose = (path: string, args: string): string =>
  `cd ${q(dir(path))} && docker compose -f ${q(base(path))} ${args}`

type Build = (path: string) => string

export interface ConfigProfile {
  id: string
  name: string
  /** its actions need root */
  sudo: boolean
  /** reloading it can lock you out (sshd): asked first */
  careful?: boolean
  match(path: string): boolean
  /** the service units its status is read from */
  units?: string[] | ((path: string) => string[])
  actions: Record<string, Build>
  /** a status command of its own (compose) */
  status?: Build
  /** the action "Save and apply" runs after the test, null for none */
  apply: string | null
}

/** reload and restart of the first unit found among `units` */
const serviceActions = (units: string[]): Record<string, Build> => ({
  reload: () => service(units, 'reload'),
  restart: () => service(units, 'restart'),
})

export const PROFILES: ConfigProfile[] = [
  {
    id: 'nginx',
    name: 'nginx',
    sudo: true,
    units: ['nginx.service'],
    apply: 'reload',
    match: path => /^\/etc\/nginx\//.test(path) || /(^|\/)nginx\.conf$/.test(path),
    actions: { test: () => `${bin(['nginx', '/usr/sbin/nginx'])}; "$b" -t`, ...serviceActions(['nginx.service']) },
  },
  {
    id: 'apache',
    name: 'Apache',
    sudo: true,
    units: ['apache2.service', 'httpd.service'],
    apply: 'reload',
    match: path => /^\/etc\/(apache2|httpd)\//.test(path),
    actions: {
      test: () => `${bin(['apachectl', 'apache2ctl', '/usr/sbin/apachectl', '/usr/sbin/apache2ctl'])}; "$b" configtest`,
      ...serviceActions(['apache2.service', 'httpd.service']),
    },
  },
  {
    id: 'sshd',
    name: 'OpenSSH',
    sudo: true,
    careful: true,
    units: ['ssh.service', 'sshd.service'],
    apply: 'reload',
    match: path => /^\/etc\/ssh\/sshd_config(\.d\/[^/]+)?$/.test(path),
    // no restart: a reload keeps the open sessions, including this one
    actions: {
      test: () => `${bin(['sshd', '/usr/sbin/sshd'])}; "$b" -t`,
      reload: () => service(['ssh.service', 'sshd.service'], 'reload'),
    },
  },
  {
    id: 'haproxy',
    name: 'HAProxy',
    sudo: true,
    units: ['haproxy.service'],
    apply: 'reload',
    match: path => /^\/etc\/haproxy\/[^/]+\.cfg$/.test(path),
    actions: {
      test: path => `${bin(['haproxy', '/usr/sbin/haproxy'])}; "$b" -c -f ${q(path)}`,
      ...serviceActions(['haproxy.service']),
    },
  },
  {
    id: 'caddy',
    name: 'Caddy',
    sudo: true,
    units: ['caddy.service'],
    apply: 'reload',
    match: path => /(^|\/)Caddyfile$/.test(path) || /^\/etc\/caddy\//.test(path),
    actions: {
      test: path =>
        `${bin(['caddy', '/usr/bin/caddy'])}; "$b" validate --config ${q(path)}${/Caddyfile$/.test(path) ? ' --adapter caddyfile' : ''}`,
      ...serviceActions(['caddy.service']),
    },
  },
  {
    id: 'systemd',
    name: 'systemd',
    sudo: true,
    apply: 'daemon-reload',
    match: path => /^\/(etc|lib|usr\/lib)\/systemd\/system\/[^/]+$/.test(path) && UNIT_EXT.test(path),
    units: path => [base(path)],
    actions: {
      test: path => `systemd-analyze verify ${q(path)}`,
      'daemon-reload': () => 'systemctl daemon-reload',
      restart: path => `systemctl daemon-reload && systemctl restart ${q(base(path))}`,
    },
  },
  {
    id: 'compose',
    name: 'Docker Compose',
    sudo: false,
    apply: 'up',
    match: path => /(^|\/)(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(path),
    actions: {
      test: path => compose(path, 'config -q'),
      up: path => compose(path, 'up -d --remove-orphans'),
      restart: path => compose(path, 'restart'),
    },
    status: path =>
      compose(
        path,
        `ps --format '{{.Service}} {{.State}}' 2>/dev/null | awk '{n++; if ($2=="running") r++} END {print "compose " (n ? r+0 "/" n : "0")}'`,
      ),
  },
  {
    id: 'sudoers',
    name: 'sudo',
    sudo: true,
    apply: null,
    match: path => path === '/etc/sudoers' || /^\/etc\/sudoers\.d\/[^/]+$/.test(path),
    actions: { test: path => `${bin(['visudo', '/usr/sbin/visudo'])}; "$b" -c -f ${q(path)}` },
  },
]

const SAFE_PATH = /^\/[^\0\n\r]*$/

export const profileFor = (path: unknown): ConfigProfile | null =>
  (typeof path === 'string' && SAFE_PATH.test(path) && PROFILES.find(profile => profile.match(path))) || null

export const actionsOf = (profile: ConfigProfile): string[] => Object.keys(profile.actions)

const unitsOf = (profile: ConfigProfile, path: string): string[] =>
  typeof profile.units === 'function' ? profile.units(path) : (profile.units ?? [])

export interface ConfigCommand {
  cmd: string
  sudo: boolean
}

function statusCommand(profile: ConfigProfile, path: string): ConfigCommand | null {
  if (profile.status) return { cmd: profile.status(path), sudo: false }
  const units = unitsOf(profile, path)
  return units.length ? { cmd: status(units), sudo: false } : null
}

/** the shell command of an action on a file; null when its profile does not offer it */
export function command(path: string, id: string, action: string): ConfigCommand | null {
  const profile = profileFor(path)
  if (!profile || profile.id !== id) return null
  if (action === 'status') return statusCommand(profile, path)
  const build = Object.hasOwn(profile.actions, action) ? profile.actions[action] : undefined
  return build ? { cmd: build(path), sudo: profile.sudo } : null
}

export interface ConfigProblem {
  line: number
  message: string
  severity: 'error' | 'warning'
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** where each checker writes the line of a problem */
const linePatterns = (file: string, name: string): RegExp[] => [
  new RegExp(`${file}:(\\d+)`), // nginx "in /etc/nginx/x:12", haproxy "[/etc/haproxy/haproxy.cfg:12]", systemd "/x.service:12:"
  new RegExp(`line (\\d+) of ${file}`), // apache "Syntax error on line 12 of /etc/apache2/x.conf"
  new RegExp(`${file}: line (\\d+)`), // sshd "/etc/ssh/sshd_config: line 12: Bad configuration option"
  new RegExp(`${file}:? (?:syntax error )?near line (\\d+)`), // sudoers ">>> /etc/sudoers: syntax error near line 12 <<<"
  new RegExp(`(?:^|[\\s/])${name}:(\\d+)`), // caddy "Caddyfile:12"
  /\byaml: line (\d+)/i, // compose "yaml: line 12: did not find expected key"
]

/** the reason of a problem, without the prefix of the tool nor the file and line (shown apart) */
function reason(lines: string[], index: number, file: string): string {
  const text = lines[index] ?? ''
  let message = text
    .replace(/^\s*(nginx: |\[ALERT\]\s*(\(\d+\)\s*)?:?\s*|>>> |AH\d+: )/, '')
    .replace(/ <<<$/, '')
    .trim()
  // Apache puts the reason on the next line
  const next = lines[index + 1]?.trim()
  if (/^Syntax error on line/.test(message) && next) message = next
  message = message
    .replace(new RegExp(`\\s*(?:in )?\\[?${file}(?::\\d+\\]?|: line \\d+)?:?`, 'g'), ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return message || text.trim()
}

const severityOf = (text: string): ConfigProblem['severity'] =>
  /\b(warn|warning)\b/i.test(text) && !/\b(emerg|error|alert|fatal)\b/i.test(text) ? 'warning' : 'error'

/** the checker's output -> the problems found in `path`, one per line (the first, most precise) */
export function problems(out: string, path: string): ConfigProblem[] {
  const file = escape(path)
  const patterns = linePatterns(file, escape(base(path)))
  const lines = String(out).split('\n')
  const found: ConfigProblem[] = []
  lines.forEach((text, index) => {
    const line = Number(patterns.map(pattern => text.match(pattern)?.[1]).find(Boolean) ?? 0)
    if (line > 0 && !found.some(problem => problem.line === line))
      found.push({ line, message: reason(lines, index, file), severity: severityOf(text) })
  })
  return found
}
