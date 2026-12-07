// The Linux lab (test/db-lab/lab.sh up): a Debian server reached over SSH with PostgreSQL, MariaDB, Redis, the Docker
// CLI on sibling containers and a demo Kubernetes cluster. The tour of the app opens it with a realistic profile.
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const LAUNCHER = path.join(__dirname, '..', 'launcher.cjs')
const LAB_KEY = path.resolve(__dirname, '..', '..', 'db-lab', '.key')

/** the SSH port of the running lab, or null when it is not running (docker port cyberdog-db-lab 22) */
export function labPort(): number | null {
  if (process.env.CYBERDOG_LAB_PORT) return Number(process.env.CYBERDOG_LAB_PORT)
  try {
    const out = execFileSync('docker', ['port', 'cyberdog-db-lab', '22'], { encoding: 'utf8', stdio: 'pipe' })
    const port = Number(out.split('\n')[0]?.split(':').pop())
    return port && fs.existsSync(LAB_KEY) ? port : null
  } catch {
    return null
  }
}

/** runs a command on the lab as its admin (to put it back as a tour expects it) */
export function labShell(command: string): void {
  execFileSync('docker', ['exec', '-u', 'admin', 'cyberdog-db-lab', 'sh', '-c', command], { stdio: 'pipe' })
}

/** the lab's server, as the sidebar lists it */
export const LAB_SERVER = 'prod-web-01'

/** a team's usual sidebar: the lab, and servers that are only listed ([id, name, host, group]) */
const LISTED: Array<[string, string, string, string]> = [
  ['db', 'db-primary', '10.0.1.20', 'production'],
  ['cache', 'cache-01', '10.0.1.31', 'production'],
  ['staging', 'staging-api', '10.0.2.15', 'staging'],
  ['ci', 'ci-runner', '10.0.2.40', 'staging'],
]

function servers(port: number): object[] {
  const listed = ([id, name, host, group]: (typeof LISTED)[number], order: number) => ({
    ...{ id, name, host, port: 22, user: 'deploy', authMode: 'key', key: LAB_KEY, group, order },
  })
  const lab = { ...listed(['lab', LAB_SERVER, '127.0.0.1', 'production'], 0), port, user: 'admin' }
  return [{ ...lab, tags: ['web', 'eu-west'] }, ...LISTED.map((server, i) => listed(server, i + 1))]
}

const GREET = [
  'if [ -z "$TARGET" ]; then',
  '  echo "cyberdog:title Deploy"',
  '  echo "cyberdog:buttons TARGET|Where?|Staging=staging|Production=production"',
  '  exit 0',
  'fi',
  'echo "Deploying storefront 2.14.1 to $TARGET from $(hostname)"',
  'echo "cyberdog:notify Deployed to $TARGET"',
].join('\n')

const ACTIONS = [
  { id: 'deploy', name: 'Deploy', script: GREET },
  { id: 'disk', name: 'Disk usage', script: 'df -h / /var | tail -n +1' },
  {
    id: 'nginx',
    name: 'Reload nginx',
    script: 'echo "nginx: configuration file /etc/nginx/nginx.conf test is successful"',
  },
]

/** the folders saved for the lab, and those of every server */
const PATHS = [
  { id: 'storefront', name: 'Storefront', path: '/home/admin/apps/storefront', serverId: 'lab' },
  { id: 'backups', name: 'Database backups', path: '/home/admin/backups', serverId: 'lab' },
  { id: 'certs', name: 'TLS certificates', path: '/etc/letsencrypt/live', serverId: 'lab' },
  { id: 'logs', name: 'System logs', path: '/var/log' },
  { id: 'cron', name: 'Cron jobs', path: '/etc/cron.d' },
]

function writeProfile(data: string, port: number): void {
  fs.mkdirSync(path.join(data, 'servers'), { recursive: true })
  fs.mkdirSync(path.join(data, 'actions'))
  const settings = { lang: 'en', lastVersion: '999.0.0', showLocalPane: true }
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify(settings))
  const groups = [
    { id: 'production', name: 'Production' },
    { id: 'staging', name: 'Staging' },
  ]
  fs.writeFileSync(path.join(data, 'groups.json'), JSON.stringify(groups))
  for (const s of servers(port) as { id: string }[])
    fs.writeFileSync(path.join(data, 'servers', s.id + '.json'), JSON.stringify(s))
  for (const a of ACTIONS) fs.writeFileSync(path.join(data, 'actions', a.id + '.json'), JSON.stringify(a))
  fs.writeFileSync(path.join(data, 'paths.json'), JSON.stringify(PATHS))
}

export interface LabApp {
  app: ElectronApplication
  page: Page
  close(): Promise<void>
}

/** Cyberdog with a throw-away profile listing the lab, in a window of the site's screenshots (1440 × 900) */
export async function launchLab(port: number): Promise<LabApp> {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-tour-')))
  writeProfile(path.join(temp, 'profile', 'Cyberdog'), port)
  // a home folder of its own: the panels of this computer's keys never show the person's own
  const home = path.join(temp, 'home')
  fs.mkdirSync(path.join(home, '.ssh', 'cyberdog'), { recursive: true })
  const key = path.join(home, '.ssh', 'cyberdog', 'deploy-acme')
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'deploy@acme.test', '-f', key])
  const app = await electron.launch({
    args: [LAUNCHER],
    env: { ...process.env, HOME: home, CYBERDOG_E2E_PROFILE: path.join(temp, 'profile') },
  })
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900))
  await page.waitForLoadState('domcontentloaded')
  return {
    app,
    page,
    async close() {
      await app.close().catch(() => {})
      fs.rmSync(temp, { recursive: true, force: true })
    },
  }
}
