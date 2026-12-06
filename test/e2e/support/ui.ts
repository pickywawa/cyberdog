// What a user does in Cyberdog, independent of how the interface is built. The scenarios only talk to this
// page object; the selectors favour what a person sees (labels, titles, roles) so they outlive markup changes.
import { expect, type Locator, type Page } from '@playwright/test'
import { text } from './texts'

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'

export class CyberdogUi {
  constructor(
    readonly page: Page,
    public lang = 'en',
  ) {}

  t(key: string, vars?: Record<string, unknown>) {
    return text(key, this.lang, vars)
  }

  // ---------- servers ----------
  serverRows(): Locator {
    return this.page.getByTestId('server-row')
  }

  serverRow(name: string): Locator {
    return this.serverRows().filter({ hasText: name })
  }

  async serverNames(): Promise<string[]> {
    return this.page.getByTestId('server-name').allTextContents()
  }

  emptyState(): Locator {
    return this.page.getByTestId('empty-state')
  }

  async openAddServerForm() {
    await this.page.getByTitle(this.t('btn.add'), { exact: true }).click()
    await expect(this.dialog()).toBeVisible()
  }

  async fillServerForm(fields: { name: string; host: string; user: string }) {
    for (const [key, value] of Object.entries(fields))
      await this.dialog().getByTestId(`server-field-${key}`).fill(value)
  }

  async fillField(labelKey: string, value: string) {
    await this.dialog()
      .getByRole('textbox', { name: this.t(labelKey), exact: true })
      .fill(value)
  }

  async submitDialog() {
    await this.dialog().getByTestId('dialog-submit').click()
  }

  /** The dialog in front (a dialog can open over another one). */
  dialog(): Locator {
    return this.page.getByRole('dialog').filter({ visible: true }).last()
  }

  async openServer(name: string) {
    await this.serverRow(name).getByTestId('server-name').click()
    await expect(this.page.getByTestId('explorer').first()).toBeVisible()
  }

  // ---------- explorer ----------
  explorer(): Locator {
    return this.page.getByTestId('explorer').first()
  }

  async goToPath(path: string) {
    const explorer = this.explorer()
    await explorer.getByTestId('file-row').first().or(explorer.getByTestId('explorer-empty')).first().waitFor()
    await explorer.getByTestId('path-crumbs').click({ position: { x: 4, y: 4 } })
    const input = explorer.getByTestId('path-input')
    await input.fill(path)
    await input.press('Enter')
    await expect(explorer.getByTestId('path-input')).toHaveValue(path)
  }

  fileRow(name: string): Locator {
    return this.explorer()
      .getByTestId('file-row')
      .filter({ has: this.page.getByTestId('file-name').getByText(name, { exact: true }) })
  }

  async fileNames(): Promise<string[]> {
    return this.explorer().getByTestId('file-name').allTextContents()
  }

  async newFolder(name: string) {
    await this.explorer().getByTitle(this.t('tb.new_folder'), { exact: true }).click()
    await this.fillField('dlg.name', name)
    await this.submitDialog()
  }

  // ---------- terminal ----------
  async openTerminal() {
    await this.page.getByTestId('view-button-term').click()
    await expect(this.page.locator('.xterm').first()).toBeVisible()
    // the shell is ready once it printed its prompt
    await expect(this.page.locator('.xterm-rows').first()).not.toHaveText(/^\s*$/, { timeout: 20000 })
  }

  async typeInTerminal(command: string) {
    const input = this.page.locator('.xterm-helper-textarea').first()
    await input.focus()
    // let the shell settle (the explorer's folder is sent as a first `cd`), then type as a person would
    await this.page.waitForTimeout(1000)
    await this.page.keyboard.type(command, { delay: 15 })
    await this.page.keyboard.press('Enter')
  }

  // ---------- settings ----------
  async openSettings() {
    await this.page.getByTitle(this.t('btn.settings'), { exact: true }).click()
    await expect(this.dialog()).toBeVisible()
  }

  async setLanguage(lang: string) {
    await this.dialog()
      .getByRole('combobox', { name: this.t('settings.lang'), exact: true })
      .selectOption(lang)
    await this.dialog()
      .getByRole('button', { name: this.t('btn.save'), exact: true })
      .click()
    this.lang = lang
  }

  serversHeading(): Locator {
    return this.page.getByTestId('servers-heading')
  }

  async pressShortcut(key: string) {
    await this.page.keyboard.press(`${MOD}+${key}`)
  }
}
