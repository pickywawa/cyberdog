// Launches the real Electron application with an isolated profile and an optional local SSH server.
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { startSshd, type Sshd } from './sshd'

const LAUNCHER = path.join(__dirname, '..', 'launcher.cjs')

export interface SeedServer {
  id: string
  name: string
}

export interface LaunchOptions {
  lang?: string
  /** Start a local OpenSSH server and save it as a Cyberdog server. */
  ssh?: boolean
}

export interface CyberdogApp {
  app: ElectronApplication
  page: Page
  temp: string
  /** A folder on the SSH server (the local disk), empty at start. */
  remote: string
  server?: SeedServer
  close(): Promise<void>
}

function writeProfile(profile: string, lang: string) {
  const data = path.join(profile, 'Cyberdog')
  fs.mkdirSync(path.join(data, 'servers'), { recursive: true })
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ lang, lastVersion: '999.0.0' }))
  return data
}

function saveServer(data: string, sshd: Sshd): SeedServer {
  const server = {
    id: 'e2e-lab',
    name: 'E2E Lab',
    host: '127.0.0.1',
    port: sshd.port,
    user: os.userInfo().username,
    authMode: 'key',
    key: sshd.userKey,
    order: 0,
  }
  fs.writeFileSync(path.join(data, 'servers', `${server.id}.json`), JSON.stringify(server, null, 2))
  return { id: server.id, name: server.name }
}

export async function launchCyberdog(options: LaunchOptions = {}): Promise<CyberdogApp> {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-e2e-')))
  const profile = path.join(temp, 'profile')
  const remote = path.join(temp, 'remote')
  fs.mkdirSync(remote)
  const data = writeProfile(profile, options.lang ?? 'en')
  let sshd: Sshd | undefined
  let server: SeedServer | undefined
  if (options.ssh) {
    sshd = await startSshd(temp)
    server = saveServer(data, sshd)
  }
  const app = await electron.launch({
    args: [LAUNCHER],
    env: { ...process.env, CYBERDOG_E2E_PROFILE: profile, ELECTRON_ENABLE_LOGGING: '1' },
  })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  return {
    app,
    page,
    temp,
    remote,
    server,
    async close() {
      await app.close().catch(() => {})
      sshd?.stop()
      fs.rmSync(temp, { recursive: true, force: true })
    },
  }
}
