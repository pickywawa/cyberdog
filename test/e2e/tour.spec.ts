// A tour of the app on the Linux lab (test/db-lab/lab.sh up): a small production web server with its services,
// containers, databases, certificates and a demo Kubernetes cluster. Each step checks what a panel shows and saves a
// screenshot; with CYBERDOG_SHOTS=<folder> they are the site's (site/assets/tour, the "Explore the app" chapter).
import { expect, test, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { LAB_SERVER, labPort, labShell, launchLab, type LabApp } from './support/lab'
import { CyberdogUi } from './support/ui'

const port = labPort()
/** a theme being worked on, on this computer */
const THEME: Record<string, string> = {
  'theme.json': '{ "name": "acme-winter", "version": "3.2.0" }\n',
  'assets/checkout.css': '.checkout { display: grid; gap: 1rem; }\n',
  'assets/header.css': '.header { position: sticky; top: 0; }\n',
  'assets/logo.svg':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>\n',
  'README.md': '# acme-winter\n\nThe storefront theme of the winter sales.\n',
}
let lab: LabApp
let page: Page
let ui: CyberdogUi
let temp: string
let local: string

test.describe.configure({ mode: 'serial' })
test.skip(!port, 'the Linux lab is not running (test/db-lab/lab.sh up)')

/** a screenshot of the window, without the pointer's hover effects */
async function shot(name: string): Promise<void> {
  await page.mouse.move(140, 640)
  // toasts go away by themselves
  await expect(page.locator('#toast')).toHaveCount(0, { timeout: 10000 })
  await page.waitForTimeout(500)
  const folder = process.env.CYBERDOG_SHOTS || test.info().outputDir
  await page.screenshot({ path: path.join(folder, name + '.png'), scale: 'css' })
}

const panel = (key: string): Locator => page.locator(`.rpanel[data-panel="${key}"]`)
const remote = (): Locator => page.getByTestId('explorer').first()

/** opens a view of the bar at the right; -> its panel */
async function openView(key: string): Promise<Locator> {
  if (!(await panel(key).isVisible())) await page.getByTestId('view-button-' + key).click()
  await expect(panel(key)).toBeVisible()
  return panel(key)
}

async function goTo(pane: Locator, folder: string): Promise<void> {
  await pane.getByTestId('path-crumbs').click({ position: { x: 4, y: 4 } })
  await pane.getByTestId('path-input').fill(folder)
  await pane.getByTestId('path-input').press('Enter')
  await expect(pane.getByTestId('path-input')).toHaveValue(folder)
}

const row = (pane: Locator, name: string): Locator =>
  pane.getByTestId('file-row').filter({ has: page.getByTestId('file-name').getByText(name, { exact: true }) })

test.beforeAll(async () => {
  // a folder of this computer, named as a person would
  temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-tour-')))
  local = path.join(temp, 'release-2.14.2')
  fs.mkdirSync(local)
  fs.writeFileSync(path.join(local, 'CHANGELOG.md'), '# 2.14.1\n\n- Faster checkout\n')
  fs.writeFileSync(path.join(local, 'storefront-2.14.2.tar.gz'), Buffer.alloc(3_500_000, 7))
  // what an earlier tour sent
  labShell('rm -f ~/apps/storefront/releases/storefront-2.14.2.tar.gz')
  lab = await launchLab(port as number)
  page = lab.page
  ui = new CyberdogUi(page)
})

test.afterAll(async () => {
  await lab?.close()
  fs.rmSync(temp, { recursive: true, force: true })
})

test('files: the server opens on its home folder', async () => {
  await ui.openServer(LAB_SERVER)
  await goTo(remote(), '/home/admin/apps/storefront')
  for (const name of ['config', 'releases', 'docker-compose.yml']) await expect(row(remote(), name)).toBeVisible()
  await shot('explorer')
})

test('editor: a configuration file opens in the built-in editor', async () => {
  await row(remote(), 'config').dblclick()
  await row(remote(), 'nginx.conf').dblclick()
  await expect(page.locator('.monaco-editor .view-lines').first()).toContainText('server_name shop.acme.test')
  await shot('editor')
})

test('terminal: a shell on the server', async () => {
  await panel('editor').getByTitle(ui.t('panel.close'), { exact: true }).click()
  await ui.openTerminal()
  await ui.typeInTerminal('systemctl list-units --type=service | head -8 && free -h')
  await expect(page.locator('.xterm-rows').first()).toContainText('Mem:', { timeout: 15000 })
  await shot('terminal')
  await page.getByTitle(ui.t('term.close'), { exact: true }).click()
  await expect(page.locator('.xterm')).toHaveCount(0)
})

test('transfers: a copy between this computer and the server, and its conflict', async () => {
  await remote().locator('.js-local-btn').click()
  const mine = page.getByTestId('explorer').nth(1)
  await goTo(mine, local)
  await goTo(remote(), '/home/admin/apps/storefront/releases')
  for (let round = 0; round < 2; round++) {
    await row(mine, 'storefront-2.14.2.tar.gz').click({ button: 'right' })
    await page
      .locator('#menu .mi', { hasText: /^\s*Copy(?![ a-z])/ })
      .first()
      .click()
    await remote()
      .locator('.table')
      .click({ button: 'right', position: { x: 20, y: 5 } })
    await page.locator('#menu .mi', { hasText: 'Paste' }).first().click()
    if (round === 0) await expect(row(remote(), 'storefront-2.14.2.tar.gz')).toBeVisible({ timeout: 20000 })
  }
  await expect(page.locator('.conflict-card')).toBeVisible()
  await shot('transfer-conflict')
  await page.locator('.conflict-card button[type=submit]').click()
  await expect(page.locator('.conflict-card')).toHaveCount(0)
  // closing this computer's pane would cancel its transfers
  await expect(remote().locator('.transfer-summary')).toContainText(ui.t('transfer.done'), { timeout: 20000 })
  // the transfers of the server's pane, this computer's pane closed
  await remote().locator('.js-local-btn').click()
  await expect(page.getByTestId('explorer')).toHaveCount(1)
  await remote().locator('.transfer-summary').hover()
  await expect(remote().locator('.transfer-widget.expanded .transfer-popover')).toContainText('Done 2', {
    timeout: 20000,
  })
  await page.waitForTimeout(3000)
  await remote().locator('.transfer-summary').hover()
  await page.screenshot({ path: path.join(process.env.CYBERDOG_SHOTS || test.info().outputDir, 'transfers.png') })
})

test('health: the server at a glance', async () => {
  const health = await openView('dashboard')
  await expect(health).toContainText('Debian GNU/Linux 12', { timeout: 20000 })
  await page.waitForTimeout(4000)
  await shot('dashboard')
})

test('processes', async () => {
  const processes = await openView('processes')
  await expect(processes).toContainText('sshd', { timeout: 20000 })
  // the CPU of a process is measured between two samples, 5 s apart
  const postgres = processes.locator('.proc-group').filter({ hasText: 'postgres' })
  await expect(postgres.locator('summary')).toContainText('%', { timeout: 20000 })
  await postgres.locator('summary').click()
  await expect(postgres.locator('.proc-row').first()).toBeVisible()
  await shot('processes')
})

test('services: systemd units, the failed one first', async () => {
  const services = await openView('services')
  await expect(services).toContainText('Failed 1', { timeout: 20000 })
  await expect(services).toContainText('backup-offsiteNightly off-site backup')
  await shot('services')
})

test('logs: the live system journal', async () => {
  const logs = await openView('logs')
  await expect(logs).toContainText('storefront-worker', { timeout: 20000 })
  await expect(logs).toContainText('backup-offsite.service: Main process exited')
  await shot('logs')
})

test('scheduled tasks: crontabs and systemd timers', async () => {
  const tasks = await openView('schedules')
  await expect(tasks).toContainText('Database backup', { timeout: 20000 })
  await expect(tasks).toContainText('Timers 4')
  await expect(tasks).toContainText('Last run failed')
  await shot('schedules')
})

test('docker: the containers of the server', async () => {
  const docker = await openView('docker')
  await expect(docker).toContainText('lab-analytics-pg', { timeout: 20000 })
  await shot('docker')
})

test('kubernetes: the pods of the cluster, with their usage', async () => {
  const kube = await openView('kube')
  await expect(kube).toContainText('storefront-7d9f8c6b5-2xkqp', { timeout: 30000 })
  await expect(kube).toContainText('CrashLoopBackOff')
  await shot('kube')
})

test('databases: the instances found, a table and its rows', async () => {
  const databases = await openView('databases')
  await expect(page.getByTestId('db-instance').first()).toBeVisible({ timeout: 30000 })
  expect(await page.getByTestId('db-instance').count()).toBeGreaterThanOrEqual(3)
  await page
    .getByTestId('db-instance')
    .filter({ hasText: /postgres/i })
    .first()
    .click()
  await page.getByTestId('db-view-data').click()
  await page.getByTestId('db-database').filter({ hasNotText: 'postgres' }).first().click()
  await page.getByTestId('db-table').first().click()
  await expect(databases.locator('table, .db-grid').first()).toBeVisible({ timeout: 20000 })
  await page.waitForTimeout(1500)
  await shot('databases')
  await page.locator('.dback .ib').first().click()
})

test('certificates: the expiry of the TLS certificates', async () => {
  const certificates = await openView('certificates')
  await expect(certificates).toContainText('shop.acme.test', { timeout: 30000 })
  await expect(certificates).toContainText('pay.acme.test')
  await shot('certificates')
})

test('ssh keys: the keys of the account', async () => {
  const keys = await openView('keys')
  await expect(keys).toContainText('cyberdog-db-lab', { timeout: 20000 })
  await expect(keys).toContainText('ci@acme-runner')
  await shot('keys')
})

test('tunnels: the database forwarded to this computer, and a SOCKS proxy', async () => {
  const tunnels = await openView('tunnels')
  await tunnels.locator('.tunnel-example').first().click()
  await ui.dialog().getByPlaceholder(ui.t('tun.name_ph')).fill('Storefront PostgreSQL')
  await ui.dialog().getByPlaceholder('5433').fill('15432')
  await ui.dialog().getByPlaceholder('5432').fill('5432')
  await ui.submitDialog()
  await tunnels.getByTitle(ui.t('tun.add'), { exact: true }).click()
  await ui.dialog().locator('select').first().selectOption('dynamic')
  await ui.dialog().getByPlaceholder(ui.t('tun.name_ph')).fill('Private network')
  await ui.dialog().getByPlaceholder('5433').fill('11080')
  await ui.submitDialog()
  await expect(page.getByTestId('tunnel-row')).toHaveCount(2)
  await expect(tunnels.locator('.tunnel-dot.active')).toHaveCount(2, { timeout: 20000 })
  await shot('tunnels')
})

test('saved folders: those of the server and those of every server', async () => {
  const paths = await openView('paths')
  await expect(paths).toContainText('Database backups')
  await expect(paths).toContainText('System logs')
  await shot('saved-paths')
  await paths.locator('.ps-row', { hasText: 'Storefront' }).click()
  await expect(row(remote(), 'docker-compose.yml')).toBeVisible()
})

test('sync: a folder of this computer kept in step with the server', async () => {
  const theme = path.join(temp, 'storefront-theme')
  fs.mkdirSync(path.join(theme, 'assets'), { recursive: true })
  for (const [name, text] of Object.entries(THEME)) fs.writeFileSync(path.join(theme, name), text)
  labShell('rm -rf ~/apps/storefront/theme')
  // the system's folder picker answers the tour's folder
  await lab.app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog
  }, theme)
  const sync = await openView('sync')
  await sync.getByTitle(ui.t('sync.add'), { exact: true }).click()
  await ui.dialog().locator('.folder-input').click()
  await expect(ui.dialog().locator('.folder-input')).toHaveValue(theme)
  await ui
    .dialog()
    .getByRole('textbox', { name: ui.t('sync.remote', { server: LAB_SERVER }) })
    .fill('/home/admin/apps/storefront/theme')
  await ui.submitDialog()
  await expect(page.locator('.sync-preview')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('.sync-preview')).toContainText('assets/')
  await shot('sync-preview')
  await page.locator('.sync-preview button.primary').click()
  await expect(sync.locator('.sync-pair')).toHaveCount(1)
  await expect(sync.locator('.sync-state')).not.toContainText(ui.t('sync.comparing'), { timeout: 20000 })
  await shot('sync')
})

test('actions: a script with its questions, run on the server', async () => {
  const actions = await openView('actions')
  await actions.getByTestId('action-card').filter({ hasText: 'Deploy' }).getByTestId('action-run').click()
  await page.locator('.action-form button', { hasText: 'Production' }).click()
  await expect(actions.getByTestId('action-result').first()).toContainText(
    'Deploying storefront 2.14.1 to production',
    {
      timeout: 20000,
    },
  )
  await shot('actions')
})

test('server form: a new server, with its connection test', async () => {
  await ui.openAddServerForm()
  await ui.fillServerForm({ name: 'staging-web', host: 'staging.acme.test', user: 'deploy' })
  await ui.dialog().locator('select[name=group]').selectOption('staging')
  // the keys of this computer's ~/.ssh/cyberdog (the tour's own home folder), shown from ~
  await ui.dialog().getByRole('tab', { name: 'SSH key' }).click()
  await ui.dialog().locator('.se-auth select').selectOption({ label: '~/.ssh/cyberdog/deploy-acme' })
  await expect(ui.dialog().locator('.se-key-status')).toContainText('ED25519')
  await shot('server-editor')
  await page.keyboard.press('Escape')
})
