// Run: npx electron test/smoke/launch-ui.cjs — what happens when a server opens, against a real OpenSSH server on 127.0.0.1 (Unix).
// Settings: Servers / Quick actions / Explorer / Transfers pages, the general choices (terminal opened automatically,
// an action at connection, an action typed in each new terminal), and each server's own choices in its Other options.
const { app } = require('electron'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), net = require('node:net'), cp = require('node:child_process'), assert = require('node:assert/strict')
const root = path.resolve(__dirname, '../..'), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-launch-ui-'))
const shots = process.env.CYBERDOG_SHOTS || temp
app.setPath('appData', path.join(temp, 'profile'))
const data = path.join(temp, 'profile', 'Cyberdog'), remote = path.join(temp, 'remote')
for (const d of [path.join(data, 'servers'), remote]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ lang: process.env.CYBERDOG_LANG || 'fr' }))
let sshd
app.on('quit', () => { sshd?.kill(); fs.rmSync(temp, { recursive: true, force: true }) })
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })

async function startSshd() {
  const bin = ['/usr/sbin/sshd', process.env.CYBERDOG_TEST_SSHD].find(f => f && fs.existsSync(f))
  const sftp = ['/usr/libexec/sftp-server', '/usr/lib/openssh/sftp-server', '/usr/lib/ssh/sftp-server'].find(f => fs.existsSync(f))
  if (!bin || !sftp) throw Error('OpenSSH sshd and sftp-server are needed for this test')
  for (const k of ['host', 'user']) cp.execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path.join(temp, k)])
  const port = await freePort()
  fs.writeFileSync(path.join(temp, 'sshd.conf'), `Port ${port}\nListenAddress 127.0.0.1\nHostKey ${temp}/host\nAuthorizedKeysFile ${temp}/user.pub\nPidFile ${temp}/sshd.pid\nStrictModes no\nUsePAM no\nPasswordAuthentication no\nKbdInteractiveAuthentication no\nSubsystem sftp ${sftp}\n`)
  sshd = cp.spawn(bin, ['-D', '-e', '-f', path.join(temp, 'sshd.conf')], { stdio: 'ignore' })
  for (let i = 0; i < 50; i++) { if (await new Promise(r => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); r(true) }); s.once('error', () => r(false)) })) return port; await new Promise(r => setTimeout(r, 100)) }
  throw Error('sshd did not start')
}

app.on('browser-window-created', (_, win) => win.webContents.once('did-finish-load', async () => {
  try {
    const js = code => win.webContents.executeJavaScript(code), pause = (ms = 250) => new Promise(r => setTimeout(r, ms))
    const wait = async (test, label, tries = 150) => { for (let i = 0; i < tries; i++) { if (typeof test === 'function' ? test() : await js(test)) return; await pause(100) } throw Error('timeout: ' + label) }
    const shot = async name => { await pause(500); fs.writeFileSync(path.join(shots, `launch-${name}.png`), (await win.webContents.capturePage()).toPNG()) }
    await wait(`typeof openFiles === 'function' && servers.length === 2`, 'servers listed')
    const started = path.join(remote, 'started.txt'), typed = path.join(remote, 'typed.txt')
    await js(`(async () => {
      quickActions = await api.invoke('actions:save', { name: 'Mark start', script: ${JSON.stringify(`echo "$(whoami)" >> ${started}`)} })
      quickActions = await api.invoke('actions:save', { name: 'Lab only', script: ${JSON.stringify(`cd ${remote}\necho typed > typed.txt`)}, serverId: 'lab' })
    })()`)

    // Settings: the pages, and the general actions only in the Quick actions page
    await js(`openSettingsModal()`)
    await wait(`!!document.querySelector('#settings-tab-servers')`, 'settings')
    const ids = await js(`[...document.querySelectorAll('.settings-nav-item')].map(b => b.id.replace('settings-tab-', ''))`)
    for (const id of ['general', 'servers', 'actions', 'explorer', 'transfers']) assert(ids.includes(id), 'page ' + id)
    assert(ids.indexOf('actions') === ids.indexOf('servers') + 1, 'Quick actions right under Servers')
    const pageOf = sel => js(`document.querySelector(${JSON.stringify(sel)}).closest('.settings-page').dataset.page`)
    assert.equal(await js(`[...document.querySelectorAll('.settings-page[data-page=servers] label.check span')][0].textContent === t('settings.restore_connections')`), true)
    assert.equal(await js(`[...document.querySelectorAll('.settings-page[data-page=explorer] span')].some(s => s.textContent === t('settings.local_pane'))`), true)
    assert.equal(await js(`[...document.querySelectorAll('.settings-page[data-page=transfers] span')].some(s => s.textContent === t('settings.max_transfers'))`), true)
    assert.equal(await js(`[...document.querySelectorAll('.settings-page[data-page=general] span')].some(s => [t('settings.restore_connections'), t('settings.local_pane'), t('settings.max_transfers')].includes(s.textContent))`), false, 'moved out of General')
    await js(`document.querySelector('#settings-tab-servers').click()`)
    const selects = `document.querySelectorAll('.settings-page[data-page=servers] select')`
    assert.deepEqual(await js(`[...${selects}[0].options].map(o => o.textContent)`), [await js(`t('launch.none')`), 'Mark start'], 'general settings: general actions only')
    await shot('settings-servers')
    await js(`[...document.querySelectorAll('.settings-page[data-page=servers] button.chip')].at(-1).click()`)
    await wait(`document.querySelector('#settings-tab-actions').classList.contains('active')`, 'See the actions goes to the Quick actions page')
    assert.deepEqual(await js(`[...document.querySelectorAll('.settings-page[data-page=actions] .qa-card b')].map(b => b.textContent)`), ['Mark start'])
    assert.equal(await js(`document.querySelectorAll('.settings-page[data-page=actions] .qa-card button').length`), 2, 'edit and delete, no run without a server')
    await shot('settings-actions')
    // an action added from the settings appears in the selects of the Servers page
    await js(`document.querySelectorAll('.settings-page[data-page=actions] .rp-actions .ib')[1].click()`)
    await wait(`!!document.querySelector('#modal form textarea')`, 'new action form over the settings')
    await js(`(() => { const f = document.querySelector('#modal form'); f.querySelector('input').value = 'Hello'; f.querySelector('textarea').value = 'echo hello'; f.querySelector('button.primary').click() })()`)
    await wait(`[...document.querySelectorAll('.settings-page[data-page=actions] .qa-card b')].some(b => b.textContent === 'Hello')`, 'action added, settings back')
    assert.equal(await js(`[...${selects}[0].options].some(o => o.textContent === 'Hello')`), true)
    // general: terminal on every server, "Mark start" at connection
    await js(`document.querySelector('#settings-tab-servers').click(); (() => { const p = document.querySelector('.settings-page[data-page=servers]'); p.querySelectorAll('input[type=checkbox]')[1].checked = true; const s = p.querySelectorAll('select')[0]; s.value = quickActions.find(a => a.name === 'Mark start').id })(); document.querySelector('.settings-save').click()`)
    await wait(`document.querySelector('#modal').hidden && settings.autoTerminal === true && !!settings.startAction`, 'general settings saved')

    // Lab's Other options: the general action is named, its own actions are offered; "Lab only" typed in each terminal
    await js(`serverForm(servers.find(s => s.id === 'lab')); true`)
    await wait(`!!document.querySelector('.launch-section select')`, 'server form with the launch section')
    await js(`[...document.querySelectorAll('.bastion-nav button, .tabbed [role=tab]')].find(b => b.textContent.includes(t('f.options')))?.click()`)
    const startOpts = await js(`[...document.querySelectorAll('.launch-section select')[0].options].map(o => o.textContent)`)
    assert.deepEqual(startOpts.slice(0, 2), [await js(`t('launch.default_named', { name: 'Mark start' })`), await js(`t('launch.none')`)], 'the general action is named')
    const opts = await js(`[...document.querySelectorAll('.launch-section select')[1].options].map(o => o.textContent)`)
    assert.equal(opts[0], await js(`t('launch.default')`))
    assert(opts.includes('Lab only · ' + await js(`t('qa.this_server')`)), 'server actions offered: ' + opts)
    await js(`(() => { const s = document.querySelectorAll('.launch-section select')[1]; s.value = quickActions.find(a => a.name === 'Lab only').id })()`)
    await shot('server-options')
    await js(`(document.querySelector('.server-editor-foot button.primary') || document.querySelector('#modal form .btns button.primary')).click()`)
    await wait(`settings.serverLaunch?.lab?.termAction === quickActions.find(a => a.name === 'Lab only').id`, 'per-server choice saved')
    await wait(`document.querySelector('#modal').hidden || !document.querySelector('.launch-section')`, 'form closed')

    // opening Lab: terminal, action at connection, terminal action typed in the shell
    await js(`openFiles(servers.find(s => s.id === 'lab')); true`)
    await wait(`tabs.length === 1 && !!tabs[0].term`, 'terminal opened automatically')
    await wait(() => fs.existsSync(started), 'action at connection ran', 200)
    await wait(() => fs.existsSync(typed), 'terminal action typed in the shell', 200)
    await wait(`document.querySelector('#toast').firstChild?.textContent === t('launch.action_done', { name: 'Mark start', server: 'Lab' })`, 'message when the action ends')
    await shot('opened')
    await js(`document.querySelector('#toast .toast-btn').click()`)
    await wait(`tabs[0].panel === 'actions' && [...tabs[0].rpanelBody.querySelectorAll('.res-title')].some(x => x.textContent.includes('Mark start'))`, 'result in the Actions view')

    // Other: "None" for this server turns the general action off; the terminal still opens (general setting)
    fs.rmSync(started); fs.rmSync(typed)
    await js(`api.invoke('settings:set', { serverLaunch: { other: { startAction: 'none' } } }).then(s => { settings = s })`)
    await js(`openFiles(servers.find(s => s.id === 'other')); true`)
    await wait(`tabs.length === 2 && !!tabs[1].term && !!tabs[1].connId`, 'Other opened with its terminal')
    await pause(1500)
    assert.equal(fs.existsSync(started), false, 'no action at connection for Other')
    assert.equal(fs.existsSync(typed), false, 'the Lab terminal action is not typed on Other')
    await shot('other-terminal')
    console.log('Launch UI passed: settings pages, general and per-server choices, terminal opened, action at connection, action typed in the terminal, None per server.')
    app.exit(0)
  } catch (e) { console.error(e); await win.webContents.capturePage().then(i => fs.writeFileSync(path.join(shots, 'launch-failure.png'), i.toPNG())).catch(() => {}); app.exit(1) }
}))
setTimeout(() => { console.error('timeout'); app.exit(1) }, 120000).unref()
startSshd().then(port => {
  const user = os.userInfo().username
  for (const [id, name, order] of [['lab', 'Lab', 1], ['other', 'Other', 2]])
    fs.writeFileSync(path.join(data, 'servers', id + '.json'), JSON.stringify({ id, name, host: '127.0.0.1', port, user, key: path.join(temp, 'user'), authMode: 'key', order }))
  require(path.join(root, 'src/main.js'))
}, e => { console.error(e); process.exit(1) })
