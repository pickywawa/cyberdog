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

  test('a folder of thousands of files renders only the rows in view (issue #10)', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    const { page, remote } = cyberdog
    const count = 5000
    const name = (index: number) => `file-${String(index).padStart(5, '0')}.txt`
    fs.mkdirSync(path.join(remote, 'archive'))
    for (let index = 0; index < count; index++) fs.writeFileSync(path.join(remote, name(index)), '')
    const ui = new CyberdogUi(page)
    await ui.openServer(SEED_SERVER.name)
    await ui.goToPath(remote)
    const status = ui.explorer().locator('.status')
    await expect(status).toContainText(ui.t('ex.items', { n: count + 1 }))
    expect(await ui.explorer().getByTestId('file-row').count()).toBeLessThan(200)

    // a row cut by a pixel in height is under 0.97; the columns may be a little wider than the window
    const whole = { ratio: 0.97 }
    // the keyboard reaches rows that were not rendered, and shows them whole
    await ui.fileRow(name(2)).click()
    await page.keyboard.press('End')
    await expect(ui.fileRow(name(count - 1))).toBeInViewport(whole)
    await page.keyboard.press('Home')
    await expect(ui.fileRow('archive')).toBeInViewport(whole)

    // a range between two rows that are never rendered together
    const table = ui.explorer().locator('.table')
    await ui.fileRow('archive').click()
    await table.evaluate(element => (element.scrollTop = element.scrollHeight))
    await ui.fileRow(name(count - 1)).click({ modifiers: ['Shift'] })
    await expect(status).toContainText(ui.t('ex.selected', { n: count + 1 }))

    // scrolled by hand: the rows are where they should be, and a click selects the right one
    await table.evaluate(element => (element.scrollTop = 2500 * 28))
    await expect(ui.fileRow(name(2502))).toBeInViewport(whole)
    await ui.fileRow(name(2502)).click()
    await expect(status).toContainText(ui.t('ex.selected', { n: 1 }))
    expect(await table.evaluate(element => element.scrollTop)).toBe(2500 * 28)

    // the path of a file opens its folder with the file selected, in view
    await ui
      .explorer()
      .getByTestId('path-crumbs')
      .click({ position: { x: 4, y: 4 } })
    await ui
      .explorer()
      .getByTestId('path-input')
      .fill(path.join(remote, name(4000)))
    await ui.explorer().getByTestId('path-input').press('Enter')
    await expect(ui.fileRow(name(4000))).toBeInViewport(whole)
    await expect(ui.fileRow(name(4000))).toHaveClass(/sel/)

    // a file dragged while the list scrolls: its row is no longer rendered when it is dropped
    await table.evaluate(element => (element.scrollTop = 2500 * 28))
    await ui.fileRow(name(2502)).hover()
    await page.mouse.down()
    const box = await table.boundingBox()
    await page.mouse.move((box?.x ?? 0) + 100, (box?.y ?? 0) + 100, { steps: 5 })
    await table.evaluate(element => (element.scrollTop = 0))
    await expect(ui.fileRow(name(2502))).toHaveCount(0)
    await ui.fileRow('archive').hover()
    await ui.fileRow('archive').hover()
    await page.mouse.up()
    await ui
      .dialog()
      .or(page.getByRole('alertdialog'))
      .getByRole('button', { name: ui.t('btn.move'), exact: true })
      .click()
    await expect.poll(() => fs.existsSync(path.join(remote, 'archive', name(2502)))).toBe(true)
  })

  test('a file of the server opens in the built-in editor on double-click', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    // like a server's readme: no extension, read-only
    fs.writeFileSync(path.join(cyberdog.remote, 'readme'), 'first steps\n')
    fs.chmodSync(path.join(cyberdog.remote, 'readme'), 0o444)
    const ui = new CyberdogUi(cyberdog.page)
    await ui.openServer(SEED_SERVER.name)
    await ui.goToPath(cyberdog.remote)
    await ui.fileRow('readme').dblclick()
    const editor = cyberdog.page.locator('.editor-panel')
    await expect(editor.locator('.ed-tab.active')).toContainText('readme')
    await expect(editor.locator('.view-lines')).toContainText('first steps')
  })

  test('the Edit with menu offers the built-in editor first', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    fs.writeFileSync(path.join(cyberdog.remote, 'notes.txt'), 'hello')
    const ui = new CyberdogUi(cyberdog.page)
    await ui.openServer(SEED_SERVER.name)
    await ui.goToPath(cyberdog.remote)
    await ui.fileRow('notes.txt').click({ button: 'right' })
    await cyberdog.page.locator('#menu .mi', { hasText: ui.t('ctx.edit_with') }).hover()
    const entries = cyberdog.page.locator('#menu .mi:not(.sub)')
    await expect(entries.filter({ hasText: ui.t('editor.internal') })).toBeVisible()
    await expect(entries.filter({ hasText: ui.t('ctx.default_app') })).toBeVisible()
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

  test('the search of the terminal finds what it displayed', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    const ui = new CyberdogUi(cyberdog.page)
    await ui.openServer(SEED_SERVER.name)
    await ui.openTerminal()
    await ui.typeInTerminal('echo needle-$((40+2))')
    await expect(cyberdog.page.locator('.xterm-rows').first()).toContainText('needle-42')
    await cyberdog.page.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+Shift+F')
    const bar = cyberdog.page.locator('.term-search')
    await expect(bar).toBeVisible()
    await bar.locator('input').fill('needle-42')
    // the command typed does not hold it, its output does
    await expect(bar.locator('.term-search-count')).toHaveText('1/1')
    await bar.locator('input').fill('needle-404')
    await expect(bar.locator('.term-search-count')).toHaveText(ui.t('term.search_none'))
    await cyberdog.page.keyboard.press('Escape')
    await expect(bar).toBeHidden()
  })

  test('the terminal copies and pastes with the keys, the menu, and directly on a right click', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    const { app, page } = cyberdog
    const ui = new CyberdogUi(page)
    const clipboard = () => app.evaluate(({ clipboard }) => clipboard.readText())
    const setClipboard = (text: string) => app.evaluate(({ clipboard }, value) => clipboard.writeText(value), text)
    const before = await clipboard()
    try {
      await ui.openServer(SEED_SERVER.name)
      await ui.openTerminal()
      await ui.typeInTerminal('echo word$((40+2))')
      const rows = page.locator('.xterm-rows').first()
      await expect(rows).toContainText('word42')
      const output = rows.locator('> div').filter({ hasText: /^word42\s*$/ })
      const word = { position: { x: 12, y: 6 } }
      const item = (key: string) => page.locator('#menu .mi', { hasText: ui.t(key) })

      // the keys
      await setClipboard('')
      await output.dblclick({ ...word, force: true })
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+c' : 'Control+Shift+C')
      await expect.poll(clipboard).toBe('word42')

      // the menu
      await setClipboard('')
      await output.click({ ...word, button: 'right', force: true })
      await item('ctx.copy').click()
      await expect.poll(clipboard).toBe('word42')
      await setClipboard('echo pasted$((40+2))')
      await output.click({ ...word, button: 'right', force: true })
      await item('ctx.paste').click()
      await expect(page.locator('.xterm-helper-textarea').first()).toBeFocused()
      await expect(rows).toContainText('echo pasted$((40+2))')
      await page.keyboard.press('Enter')
      await expect(rows).toContainText('pasted42')

      // directly, once chosen in the settings
      await ui.openSettings()
      await ui
        .dialog()
        .getByRole('tab', { name: ui.t('settings.tab.terminal') })
        .click()
      await ui
        .dialog()
        .getByRole('checkbox', { name: ui.t('term.right_click_paste') })
        .check()
      await ui
        .dialog()
        .getByRole('button', { name: ui.t('btn.save'), exact: true })
        .click()
      await setClipboard('')
      await output.dblclick({ ...word, force: true })
      // macOS: Control-click is a right click too
      if (process.platform === 'darwin') await output.click({ ...word, modifiers: ['Control'], force: true })
      else await output.click({ ...word, button: 'right', force: true })
      await expect.poll(clipboard).toBe('word42')
      // the selection is gone: the next one pastes
      await setClipboard('echo direct$((40+2))')
      await output.click({ ...word, button: 'right', force: true })
      await expect(rows).toContainText('echo direct$((40+2))')
      await expect(page.locator('#menu')).toBeHidden()
    } finally {
      await setClipboard(before)
    }
  })

  test('the log of a terminal opens in the editor and follows the terminal', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    const ui = new CyberdogUi(cyberdog.page)
    await ui.openServer(SEED_SERVER.name)
    await ui.openTerminal()
    await cyberdog.page.getByTestId('term-log').click()
    // not logged yet: logging is offered for this server
    await cyberdog.page
      .getByRole('alertdialog', { name: ui.t('termlog.title') })
      .getByRole('button', { name: ui.t('termlog.enable'), exact: true })
      .click()
    const editor = cyberdog.page.locator('.editor-panel')
    await expect(editor.locator('.ed-tab.active')).toContainText('.log')
    // the terminal keeps the keyboard: what is typed goes to the shell, not to the log
    await expect(cyberdog.page.locator('.xterm-helper-textarea').first()).toBeFocused()
    await cyberdog.page.keyboard.type('echo logged-$((40+2))', { delay: 15 })
    await cyberdog.page.keyboard.press('Enter')
    await expect(editor.locator('.view-lines')).toContainText('logged-42', { timeout: 15000 })
    const folder = path.join(cyberdog.temp, 'profile', 'Cyberdog', 'terminal-logs')
    const files = fs.readdirSync(folder)
    expect(files).toHaveLength(1)
    expect(fs.readFileSync(path.join(folder, String(files[0])), 'utf8')).toMatch(/^logged-42$/m)
    const settings = JSON.parse(
      fs.readFileSync(path.join(cyberdog.temp, 'profile', 'Cyberdog', 'settings.json'), 'utf8'),
    )
    expect(Object.values(settings.serverLaunch)).toEqual([expect.objectContaining({ termLog: true })])
  })

  test('the command palette runs again a command of the history', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    const ui = new CyberdogUi(cyberdog.page)
    await ui.openServer(SEED_SERVER.name)
    await ui.openTerminal()
    await ui.typeInTerminal('echo palette-$((6*7))')
    const rows = cyberdog.page.locator('.xterm-rows').first()
    const shown = async () => ((await rows.innerText()).match(/^palette-42$/gm) ?? []).length
    await expect.poll(shown).toBe(1)
    await cyberdog.page.getByTestId('term-palette').click()
    const palette = cyberdog.page.locator('.term-palette')
    await palette.locator('input').fill('palette')
    await expect(palette.locator('.term-palette-item').first()).toContainText('echo palette-$((6*7))')
    await cyberdog.page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
    await expect(palette).toBeHidden()
    await expect.poll(shown).toBe(2)
  })

  test('two files of the server are compared side by side', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    fs.writeFileSync(path.join(cyberdog.remote, 'a.conf'), 'port=80\nhost=web\n')
    fs.writeFileSync(path.join(cyberdog.remote, 'b.conf'), 'port=8080\nhost=web\n')
    const ui = new CyberdogUi(cyberdog.page)
    await ui.openServer(SEED_SERVER.name)
    await ui.goToPath(cyberdog.remote)
    await ui.fileRow('a.conf').click()
    await ui.fileRow('b.conf').click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] })
    await ui.fileRow('b.conf').click({ button: 'right' })
    await cyberdog.page.locator('#menu .mi', { hasText: ui.t('diff.compare_two') }).click()
    const editor = cyberdog.page.locator('.editor-panel')
    await expect(editor.locator('.ed-tab.active')).toContainText('a.conf ↔ b.conf')
    await expect(editor.locator('.monaco-diff-editor')).toBeVisible()
    // in a narrow window the diff is inline: the deleted lines show in the modified editor as their own .view-lines
    const modified = editor.locator('.monaco-diff-editor .editor.modified .view-lines:not(.line-delete)')
    await expect(modified).toContainText('port=8080')
  })

  test('the health panel says whether the system has updates', async () => {
    cyberdog = await launchCyberdog({ ssh: true })
    const ui = new CyberdogUi(cyberdog.page)
    await ui.openServer(SEED_SERVER.name)
    await cyberdog.page.getByTestId('view-button-dashboard').click()
    const card = cyberdog.page.getByTestId('pkg-card')
    await expect(card).toBeVisible()
    // the local test server has apt, dnf, apk or none of them
    const known = card.getByTestId('pkg-summary')
    await expect(known.or(card.getByText(ui.t('pkg.unsupported')))).toBeVisible({ timeout: 60000 })
  })
})
