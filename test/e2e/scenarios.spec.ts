// End-to-end scenarios: the contract the interface must keep through the rewrite.
import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { launchCyberdog, SEED_SERVER, type CyberdogApp } from './support/app'
import { sshdAvailable } from './support/sshd'
import { CyberdogUi } from './support/ui'

let cyberdog: CyberdogApp | undefined

test.afterEach(async () => {
  await cyberdog?.close()
  cyberdog = undefined
})

test('first launch shows the welcome screen and no server', async () => {
  cyberdog = await launchCyberdog()
  const ui = new CyberdogUi(cyberdog.page)
  await expect(ui.emptyState()).toBeVisible()
  await expect(ui.emptyState()).toContainText(ui.t('empty.title'))
  await expect(ui.serverRows()).toHaveCount(0)
  await expect(ui.serversHeading()).toHaveText(ui.t('app.servers'))
})

test('a server added with the form appears in the sidebar', async () => {
  cyberdog = await launchCyberdog()
  const ui = new CyberdogUi(cyberdog.page)
  await ui.openAddServerForm()
  await ui.fillServerForm({ name: 'Production', host: '10.0.0.5', user: 'deploy' })
  await ui.submitDialog()
  await expect(ui.serverRow('Production')).toBeVisible()
  await expect(ui.serverRow('Production')).toContainText('deploy@10.0.0.5')
  const saved = fs.readdirSync(path.join(cyberdog.temp, 'profile', 'Cyberdog', 'servers'))
  expect(saved).toHaveLength(1)
})

test('the language chosen in the settings applies to the interface', async () => {
  cyberdog = await launchCyberdog()
  const ui = new CyberdogUi(cyberdog.page)
  await ui.openSettings()
  await ui.setLanguage('fr')
  await expect(ui.serversHeading()).toHaveText(ui.t('app.servers'))
})

test.describe('with an SSH server', () => {
  test.skip(!sshdAvailable(), 'OpenSSH sshd is not installed')

  test('the explorer lists, creates and shows files of the server', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    fs.writeFileSync(path.join(cyberdog.remote, 'notes.txt'), 'hello')
    fs.mkdirSync(path.join(cyberdog.remote, 'logs'))
    const ui = new CyberdogUi(cyberdog.page)
    await ui.openServer(SEED_SERVER.name)
    await ui.goToPath(cyberdog.remote)
    await expect(ui.fileRow('notes.txt')).toBeVisible()
    await expect(ui.fileRow('logs')).toBeVisible()
    await ui.newFolder('backups')
    await expect(ui.fileRow('backups')).toBeVisible()
    expect(fs.statSync(path.join(cyberdog.remote, 'backups')).isDirectory()).toBe(true)
  })

  test('the connection test of the server form reaches the server', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    const ui = new CyberdogUi(cyberdog.page)
    await ui.serverRow(SEED_SERVER.name).click({ button: 'right' })
    await cyberdog.page.locator('#menu .mi', { hasText: ui.t('srv.edit') }).click()
    const form = ui.dialog()
    await form.locator('.se-test-btn').click()
    // a server seen for the first time: its fingerprint is accepted first
    await cyberdog.page
      .getByRole('dialog', { name: ui.t('bastion.trust_title') })
      .getByRole('button', { name: ui.t('bastion.trust_accept') })
      .click()
    const result = form.locator('.bastion-test-result')
    await expect(result).toHaveClass(/good/, { timeout: 20000 })
  })

  test('the terminal runs commands on the server', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    const ui = new CyberdogUi(cyberdog.page)
    await ui.openServer(SEED_SERVER.name)
    await ui.openTerminal()
    const marker = path.join(cyberdog.remote, 'from-terminal.txt')
    await ui.typeInTerminal(`echo terminal-ok > '${marker}'`)
    await expect
      .poll(() => fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').trim(), { timeout: 15000 })
      .toBe('terminal-ok')
  })
})
