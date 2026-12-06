const $ = s => document.querySelector(s)
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
const uid = () => crypto.randomUUID()
const join = (a, b) => (a === '/' ? '' : a) + '/' + b
const { icon, fileIcon } = icons

// Poignée de redimensionnement : get() lit la taille de départ, set(px) l'applique (bornée), dir = -1 si tirer vers la gauche/haut agrandit.
function dragResize(handle, { axis = 'x', dir = 1, min, max, get, set, done }) {
  handle.onmousedown = ev => {
    ev.preventDefault()
    const p0 = axis === 'x' ? ev.clientX : ev.clientY
    const v0 = get()
    document.body.classList.add('resizing', 'resizing-' + axis)
    const move = e => set(Math.max(min, Math.min(typeof max === 'function' ? max() : max, v0 + dir * ((axis === 'x' ? e.clientX : e.clientY) - p0))))
    const up = () => {
      removeEventListener('mousemove', move)
      removeEventListener('mouseup', up)
      document.body.classList.remove('resizing', 'resizing-' + axis)
      done?.()
    }
    addEventListener('mousemove', move)
    addEventListener('mouseup', up)
  }
}
const root = document.documentElement
const saveSize = (key, v) => localStorage.setItem('cyberdog.' + key, v)
const loadSize = (key, def) => +localStorage.getItem('cyberdog.' + key) || def
const { LANGS } = i18n

let lang = 'en'
let theme = 'dracula'
let settings = { lang: 'en', theme: 'dracula', defaultEditor: 'internal', configPath: '', autoDownload: false }
let servers = []
let tabs = []
let restoringConnections = false
function rememberConnections() {
  // the folder of each explorer (not the local pane); a folder still loading keeps the one it is opening
  if (!restoringConnections && settings.restoreConnections) api.send('session:update', tabs.filter(tb => !tb.closed && tb.kind === 'files').map(tb => ({ serverId: tb.server.id, terminal: !!tb.term, paths: (tb.panes || []).filter(p => !p.localPane).map(p => p.path || p.wantedPath).filter(Boolean) })))
}
let activeId = null
let toastTimer
const t = (k, v) => i18n.t(lang, k, v)

// ---------- i18n / thèmes ----------
const THEMES = {
  system: ['#ffffff', '#16171d'],
  light: ['#4f6bff', '#19c3d6'],
  lavender: ['#7c5cff', '#c25cf0'],
  sand: ['#d2691e', '#e3a33a'],
  mint: ['#0e9f74', '#13b3c4'],
  dark: ['#6d8bff', '#22d3c5'],
  nebula: ['#a98bff', '#e3a1ff'],
  midnight: ['#3ea6ff', '#7c5cff'],
  dracula: ['#bd93f9', '#ff79c6'],
  forest: ['#34d399', '#a3e635'],
  sunset: ['#ff7a59', '#ffc46b'],
}
const mq = matchMedia('(prefers-color-scheme: dark)')
const termTheme = () => {
  const s = getComputedStyle(document.documentElement)
  const v = n => s.getPropertyValue(n).trim()
  return { background: v('--term-bg'), foreground: v('--term-fg'), cursor: v('--accent'), selectionBackground: v('--sel') }
}
function applyTheme() {
  document.documentElement.dataset.theme = theme === 'system' ? (mq.matches ? 'dark' : 'light') : theme
  tabs.forEach(tb => tb.terms?.forEach(p => (p.term.options.theme = termTheme())))
  if (typeof refreshEditorTheme === 'function') refreshEditorTheme()
  $('#btn-theme .lbl').textContent = t('theme.' + theme)
}
mq.onchange = applyTheme

function applyIcons(root) { root.querySelectorAll('[data-icon]').forEach(e => (e.innerHTML = icon(e.dataset.icon))) }
function applyI18n(root) {
  root.querySelectorAll('[data-i18n]').forEach(e => (e.textContent = t(e.dataset.i18n)))
  root.querySelectorAll('[data-i18n-title]').forEach(e => (e.title = t(e.dataset.i18nTitle)))
  root.querySelectorAll('[data-i18n-ph]').forEach(e => (e.placeholder = t(e.dataset.i18nPh)))
}
function refreshLanguage() {
  document.documentElement.lang = lang
  document.documentElement.dir = i18n.RTL.has(lang) ? 'rtl' : 'ltr'
  applyI18n(document)
  paintUpdateBadge()
  $('#btn-theme').title = t('theme')
  $('#btn-lang').title = t('language')
  $('#btn-theme .lbl').textContent = t('theme.' + theme)
  $('#btn-lang .lbl').textContent = LANGS[lang]
  updateAccount(accountState)
  renderServers()
  tabs.forEach(tb => {
    applyI18n(tb.el)
    tb.panes.forEach(p => { draw(p); paintSearch(p); paintPathsBox(p) })
    renderPanel(tb)
    updateBar(tb)
    tb.repaint?.()
  })
}

// messages d'erreur ssh2/Node → texte traduit
const AUTH_FAIL = /authentication methods failed|authentication failure/i
function errText(e) {
  const m = e.message || String(e)
  if(m.startsWith('vault.')||m.startsWith('bastion.')||m.startsWith('tunnel.')||m.startsWith('lterm.')||m==='imp.route_conflict')return t(m)
  if (/EADDRINUSE/.test(m)) return t('tunnel.port_in_use')
  if (['server_write_required','access_denied','owner_required','auth_required'].includes(m)) return t('err.denied')
  if(['group_in_use','invalid_group','invalid_asset','script_changed'].includes(m))return t('shared.'+m)
  if (m.includes('KEY_PASSPHRASE_REQUIRED')) return t('keys.unlock')
  if (AUTH_FAIL.test(m)) return t('err.auth')
  if (/ECONNREFUSED/.test(m)) return t('err.refused')
  if (/ETIMEDOUT|timed out/i.test(m)) return t('err.timeout')
  if (/ENOTFOUND|EAI_AGAIN/.test(m)) return t('err.notfound')
  if (/EHOSTUNREACH|ENETUNREACH/.test(m)) return t('err.unreachable')
  if (/permission denied/i.test(m)) return t('err.denied')
  return m
}

// ---------- UI utils ----------
// action: { label, fn } adds a button to the message (e.g. "Show in Finder" after a download)
function toast(msg, err, ms = 3500, action) {
  const el = $('#toast')
  el.textContent = msg
  if (action) el.append(h('button', { type: 'button', className: 'toast-btn', textContent: action.label, onclick: () => { el.hidden = true; action.fn() } }))
  el.className = err ? 'err' : ''
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.hidden = true), ms)
}
api.on('toast', toast)

let updateState
let paintSettingsUpdate = () => {}
function paintUpdateBadge() {
  const button = $('#app-update')
  const state = updateState
  // with "install updates automatically", the update downloads and installs at quit without a word: no badge
  // (it comes back if this copy falls back to the release package)
  button.hidden = !state || state.state === 'current' || state.state === 'error' || !!state.installOnQuit
  if (button.hidden) return
  button.textContent = state.state === 'downloading'
    ? t('update.downloading', { percent: state.percent ?? 0 })
    : t('update.new')
  button.title = t('update.title', { version: state.version })
  button.disabled = state.state === 'downloading'
}
api.on('app:update', state => {
  updateState = state
  paintUpdateBadge()
  paintSettingsUpdate()
})
$('#app-update').onclick = () => api.invoke('app:update:action').catch(e => toast(errText(e), true))

const hideMenu = () => ($('#menu').hidden = true)
// items : { label, icon?, swatch?, checked?, danger?, fn | children } ou '-'
function menu(x, y, items, { up = false } = {}) {
  const m = $('#menu')
  m.replaceChildren()
  const build = (items, parent) => {
    // no separator at the ends nor two in a row (items come and go with the selection)
    items = items.reduce((out, it) => it === '-' && (!out.length || out.at(-1) === '-') ? out : [...out, it], [])
    while (items.at(-1) === '-') items.pop()
    for (const it of items) {
      if (it === '-') { parent.append(h('hr')); continue }
      const lead = it.swatch ? h('span', { className: 'sw', style: `background: linear-gradient(135deg, ${it.swatch[0]} 50%, ${it.swatch[1]} 50%)` }) : h('span', { className: 'mi-ic', innerHTML: it.icon ? icon(it.icon) : '' })
      const li = h('div', { className: 'mi' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : '') }, lead, h('span', { className: 'mi-t', textContent: it.label }), ...(it.hint ? [h('kbd', { className: 'mi-k', textContent: it.hint })] : []), h('span', { className: 'mi-chk', innerHTML: it.checked ? icon('check') : '' }))
      if (it.children) {
        li.classList.add('sub')
        const sub = h('div', { className: 'submenu' })
        li.append(sub)
        li.onmouseenter = async () => { if (!sub.childElementCount) build(await it.children(), sub) }
      } else if (!it.disabled) li.onclick = () => { hideMenu(); it.fn() }
      parent.append(li)
    }
  }
  build(items, m)
  m.hidden = false
  m.classList.toggle('flip', x > innerWidth - 460)
  m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px'
  m.style.top = Math.max(8, Math.min(up ? y - m.offsetHeight : y, innerHeight - m.offsetHeight - 8)) + 'px'
}
addEventListener('mousedown', e => {
  if (!e.target.closest('#menu')) hideMenu()
  if (!e.target.closest('.searchbox, .js-search-btn')) tabs.forEach(tb => tb.panes.forEach(p => (p.searchBox.hidden = true)))
  if (!e.target.closest('.pathsbox, .js-paths-btn')) hidePathsBoxes()
  if (!e.target.closest('.filterbox, .js-filter-btn')) tabs.forEach(tb => tb.panes.forEach(p => (p.filterBox.hidden = true)))
})
// raccourcis clavier : voir shortcuts.js
addEventListener('blur', hideMenu)
addEventListener('keydown', e => e.key === 'Escape' && hideMenu())
// évite que Electron navigue vers un fichier déposé hors zone
addEventListener('dragover', e => e.preventDefault())
addEventListener('drop', e => e.preventDefault())

// NB : un handler on* qui renvoie false annule l'action par défaut (focus, saisie) : toujours des blocs ici.
function tabLayout(tabs, fields, rows) {
  const pages = tabs.map(([key]) => h('section', { className: 'tab-page', hidden: key !== tabs[0][0] }, ...rows.filter((_, i) => fields[i].tab === key)))
  const nav = h('nav', { className: 'tab-nav' }, ...tabs.map(([, label, ico], i) => h('button', {
    type: 'button', ariaSelected: String(!i),
    onclick: () => pages.forEach((pg, j) => { pg.hidden = j !== i; nav.children[j].setAttribute('aria-selected', String(j === i)) }),
  }, h('span', { innerHTML: icon(ico) }), h('span', { textContent: label }))))
  return h('div', { className: 'tab-layout' }, nav, h('div', { className: 'tab-pages' }, ...pages))
}
// cls: an extra class for the card; expandable: a button in the title grows the dialog to the window (and back)
function modal(title, fields, okLabel, { wide = false, tabs = [], cls = '', expandable = false } = {}) {
  return new Promise(resolve => {
    const m = $('#modal')
    const previous = !m.hidden ? {nodes:[...m.childNodes],mousedown:m.onmousedown} : null
    const inputs = fields.map(f => {
      if (f.type === 'checkbox') return h('input', { type: 'checkbox', checked: !!f.value })
      // a folder on this computer: chosen with the system dialog (f.pick(current) -> path | null)
      if (f.type === 'folder') { const inp = h('input', { type: 'text', value: f.value || '', placeholder: f.placeholder || '', readOnly: true, className: 'folder-input' }); inp.onclick = async () => { const p = await f.pick(inp.value); if (p) inp.value = p }; return inp }
      if (f.type === 'textarea') return h('textarea', { value: f.value || '', placeholder: f.placeholder || '', rows: f.rows || 12, spellcheck: false, readOnly:!!f.readOnly })
      if (f.type === 'select') {
        const sel = h('select', { className: 'lsel full', disabled:!!f.disabled }, ...f.options.map(([v, label, scope]) => Object.assign(h('option', { value: v, textContent: label }),{_scope:scope})))
        sel.value = f.value || ''
        return sel
      }
      return h('input', { type: f.type || 'text', value: f.value || '', placeholder: f.placeholder || '', readOnly:!!f.readOnly })
    })
    const locationIndex=fields.findIndex(f=>f.name==='teamId')
    if(locationIndex>=0){const sync=()=>{const scope=inputs[locationIndex].value;fields.forEach((f,i)=>{if(f.name==='group'){for(const option of inputs[i].options){option.disabled=!!option.value&&option._scope!==scope;option.hidden=option.disabled}if(inputs[i].selectedOptions[0]?.disabled)inputs[i].value=''}if(f.requireScope!==undefined){inputs[i].disabled=f.requireScope!==scope;if(inputs[i].disabled)inputs[i].checked=true}})};inputs[locationIndex].onchange=sync;sync()}
    const rows = fields.map((f, i) => f.type === 'checkbox' ? h('label', { className: 'check' }, inputs[i], h('span', { textContent: f.label }))
      : f.type === 'folder' ? h('label', {}, f.label, h('span', { className: 'folder-field' }, inputs[i], h('button', { type: 'button', textContent: f.placeholder, onclick: () => inputs[i].click() })))
      : h('label', {}, f.label, inputs[i]))
    const typeAt = fields.findIndex(f => f.name === 'type')
    if (typeAt >= 0) {
      // a field is shown for its `types`, and only while its controlling field (`when: [name, value]`) has that value
      const sync = () => {
        fields.forEach((f, i) => {
          if (!f.types && !f.when) return
          const ctl = f.when && inputs[fields.findIndex(x => x.name === f.when[0])]
          rows[i].hidden = !!(f.types && !f.types.includes(inputs[typeAt].value)) || !!(ctl && !whenMatches(f.when, ctl.value))
        })
      }
      inputs[typeAt].onchange = sync
      fields.forEach(f => { if (f.when) { const c = inputs[fields.findIndex(x => x.name === f.when[0])]; if (c) c.addEventListener('change', sync) } })
      sync()
    }
    const close = v => { if(previous){m.replaceChildren(...previous.nodes);m.hidden=false;m.onmousedown=previous.mousedown}else{m.hidden=true;m.replaceChildren()} resolve(v) }
    const form = h('form', {
      className: 'card' + (wide ? ' wide' : '') + (tabs.length ? ' tabbed' : '') + (cls ? ' ' + cls : ''),
      onsubmit: e => { e.preventDefault(); close(Object.fromEntries(fields.map((f, i) => [f.name, f.type === 'checkbox' ? inputs[i].checked : inputs[i].value]))) },
      onkeydown: e => { if (e.key === 'Escape') close(null) },
    },
      expandable ? h('div', { className: 'card-head' }, h('h3', { textContent: title }), h('button', { type: 'button', className: 'ib card-expand', innerHTML: icon('maximize'), title: t('dlg.expand'), ariaLabel: t('dlg.expand'),
        onclick: e => { const card = e.currentTarget.closest('.card'), on = card.classList.toggle('expanded'); e.currentTarget.innerHTML = icon(on ? 'minimize' : 'maximize'); e.currentTarget.title = t(on ? 'dlg.shrink' : 'dlg.expand') } })) : h('h3', { textContent: title }),
      ...(tabs.length ? [tabLayout(tabs, fields, rows)] : rows),
      h('div', { className: 'btns' },
        h('button', { type: 'button', textContent: t('btn.cancel'), onclick: () => close(null) }),
        h('button', { className: 'primary', textContent: okLabel })))
    form.querySelector('.btns .primary').dataset.testid = 'dialog-submit'
    form.setAttribute('role', 'dialog')
    m.onmousedown = e => { if (e.target === m) close(null) }
    m.replaceChildren(form)
    m.hidden = false
    inputs[0].focus()
    inputs[0].select?.()
  })
}

// ---------- Serveurs ----------
let groups = []
let srvQuery = ''

// s : serveur à modifier ; duplicate : s sert de modèle pour un NOUVEAU serveur (mot de passe repris si laissé vide)
async function serverForm(s, { duplicate = false } = {}) {
  if (await workspaceServerForm(s, { duplicate })) return
  const edit = s && !duplicate
  const keepPass = s?.hasPass ? t(duplicate ? 'f.pass_same' : 'f.pass_keep') : t('f.pass_ph')
  const g = 'general'
  const own = s?.id ? launchPrefs(s) : {}
  const form = await modal(edit ? t('form.edit_title') : t('form.add_title'), [
    { tab: g, name: 'type', label: t('f.type'), type: 'select', value: s?.type || 'ssh', disabled: !!s, options: serverTypeOptions() },
    ...(sharedLocationField(duplicate?null:s)?[{ tab: g, ...sharedLocationField(duplicate?null:s) }]:[]),
    { tab: g, name: 'name', label: t('f.name'), value: duplicate ? t('srv.copy_name', { name: s.name }) : s?.name, placeholder: t('f.name_ph') },
    ...(groups.length ? [{ tab: g, name: 'group', label: t('f.group'), type: 'select', value: s?.group || '', options: [['', t('f.group_none')], ...groups.map(x => [x.id, x.name, x.teamId || ''])] }] : []),
    { tab: g, name: 'host', label: t('f.host'), value: s?.host, placeholder: '192.168.1.10', types: ['ssh'] },
    { tab: g, name: 'port', label: t('f.port'), value: s?.port ?? 22, types: ['ssh'] },
    { tab: g, name: 'user', label: t('f.user'), value: s?.user, placeholder: 'root', types: ['ssh'] },
    { tab: g, name: 'pass', label: t('f.pass'), type: 'password', placeholder: keepPass, types: ['ssh'] },
    ...storageFieldDefs(s, keepPass).map(d => ({ tab: g, ...d })),
    { tab: 'options', name: 'website', label: t('f.website'), value: s?.website, placeholder: 'https://example.com' },
    { tab: 'options', name: 'tags', label: t('f.tags'), value: (s?.tags || []).join(', '), placeholder: t('f.tags_ph') },
    { tab: 'options', name: 'downloadDir', label: t('f.download_dir'), value: s?.downloadDir, placeholder: '~/Downloads' },
    // when the server opens (this computer's settings, not the server's: see launchSection in panels.js)
    { tab: 'options', name: 'autoTerminal', label: t('launch.auto_terminal'), type: 'checkbox', value: !!own.autoTerminal, types: ['ssh'] },
    { tab: 'options', name: 'startAction', label: t('launch.start_action'), type: 'select', value: own.startAction || '', options: launchOptions(edit ? s : null, 'startAction'), types: ['ssh'] },
    { tab: 'options', name: 'termAction', label: t('launch.term_action'), type: 'select', value: own.termAction || '', options: launchOptions(edit ? s : null, 'termAction'), types: ['ssh'] },
  ], edit ? t('btn.save') : t('btn.add_ok'), { tabs: [[g, t('settings.tab.general'), 'server'], ['options', t('f.options'), 'sliders']] })
  if (!form) return
  const launch = { autoTerminal: form.autoTerminal, startAction: form.startAction, termAction: form.termAction }
  delete form.autoTerminal; delete form.startAction; delete form.termAction
  const v = storagePayload(form, storageFieldDefs(null, ''))
  v.tags = v.tags.split(',').map(x => x.trim()).filter(Boolean)
  const before = new Set(servers.map(x => x.id))
  try { servers = await api.invoke('servers:save', { ...v, id: edit ? s.id : undefined, copyFrom: duplicate ? s.id : undefined }); renderServers() } catch (e) { return toast(errText(e), true) }
  await saveLaunchPrefs(savedServerId(s, edit, before), form.type === 'ssh' || (!form.type && isShell(s || {})) ? launch : {})
}

// mot de passe manquant ou refusé : on le demande, on l'enregistre, l'appelant réessaie
async function askPassword(s) {
  // cloud drives: an expired or revoked sign-in is renewed through the browser (once; a first sign-in that failed is not retried)
  if (isDrive(s)) {
    if (!s.hasPass) return false
    try { servers = await api.invoke('servers:save', { ...s, resetAuth: true }); renderServers(); return true } catch (e) { toast(errText(e), true); return false }
  }
  if(s.vaultId){toast(t('vault.ssh_failed'),true);return false}
  const v = await modal(t('pw.title', { target: serverTarget(s) }), [{ name: 'pass', label: t(s.type === 's3' ? 'f.secret_key' : ['azure', 'azurefiles'].includes(s.type) ? 'f.account_key' : 'f.pass'), type: 'password' }], t('btn.connect'))
  if (!v?.pass) return false
  try { servers = await api.invoke('servers:save', { ...s, pass: v.pass }); renderServers(); return true } catch (e) { toast(errText(e), true); return false }
}

async function deleteServerWithProgress(s){
 const content=h('div',{className:'server-operation',role:'status'},h('span',{className:'server-spinner'}),h('span',{textContent:typeof editorText==='function'?editorText('delete'):t('srv.delete')+'…'}))
 let pending=true
 const close=typeof showAccountDialog==='function'?showAccountDialog(content,t('srv.delete'),'server-operation-dialog',()=>{},{canClose:()=>!pending}):()=>{}
 try{servers=await api.invoke('servers:delete',s.id);renderServers()}catch(e){toast(errText(e),true)}finally{pending=false;close()}
}

const isShell = s => !s.type || s.type === 'ssh'
// SSH servers and FTP (SITE CHMOD) expose Unix permissions
// S3 (presigned URL) and Azure (SAS) can hand out time-limited read links
const canLink = s => s.type === 's3' || (s.type === 'azure' && s.azureAuth !== 'entra')
const hasPerms = s => isShell(s) || s.type === 'ftp' || (s.type === 'local' && api.platform !== 'win32')
const isDrive = s => ['dropbox', 'onedrive', 'gdrive'].includes(s.type)
const LOCAL_PANE_SERVER = { id: 'local', type: 'local', name: 'Local' }
const serverTarget = s => s.type === 'local' ? t('ex.local_name') : ({
  s3: `S3 · ${s.bucket || s.host}`, webdav: `WebDAV · ${s.host}`, azure: `Azure · ${s.user}${s.bucket ? '/' + s.bucket : ''}`, azurefiles: `Azure Files · ${s.user}${s.bucket ? '/' + s.bucket : ''}`,
  ftp: `${s.security === 'none' ? 'FTP' : 'FTPS'} · ${s.user}@${s.host}`, smb: `SMB · ${s.host}/${s.bucket}`, dropbox: t('type.dropbox'), onedrive: t('type.onedrive'), gdrive: t('type.gdrive'),
}[s.type] ?? `${s.user}@${s.host}`)
const hue = name => Math.abs([...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)) % 360
let dragId = null
let dragGroup = null
const groupOf = s => groups.find(g => g.id === s.group)

const setFavorite = async (s, on) => { servers = await api.invoke('servers:update', s.id, { favorite: on }); renderServers() }
const setGroupFav = async (g, on) => { groups = await api.invoke('groups:update', g.id, { favorite: on }); renderServers() }
const moveToGroup = async (s, gid) => { if(gid&&(groups.find(g=>g.id===gid)?.teamId||'')!==(s.teamId||''))return; servers = await api.invoke('servers:update', s.id, { group: gid }); renderServers() }

async function groupForm(g) {
  const v = await modal(g ? t('grp.rename') : t('grp.new'), [...(sharedLocationField(g)?[sharedLocationField(g)]:[]),{ name: 'name', label: t('grp.name'), value: g?.name }], g ? t('btn.save') : t('btn.create'))
  if (!v) return
  try { groups = await api.invoke('groups:save', { id: g?.id, ...v }); renderServers() } catch (e) { toast(errText(e), true) }
}
async function deleteGroup(g) {
  if (!confirm(t('grp.confirm_delete', { name: g.name }))) return
  const r = await api.invoke('groups:delete', g.id)
  groups = r.groups
  servers = r.servers
  renderServers()
}

const starBtn = (on, onclick) => h('button', { className: 'ib fav' + (on ? ' favon' : ''), innerHTML: icon('star'), title: t(on ? 'fav.remove' : 'fav.add'), onclick: e => { e.stopPropagation(); onclick() } })

function serverRow(s, activeServer) {
  if(s.loading)return h('li',{className:'srv loading',ariaBusy:'true'},h('div',{className:'txt'},h('span',{className:'name',textContent:s.name}),h('small',{className:'host',textContent:typeof editorText==='function'?editorText('pending'):'…'})),h('span',{className:'server-spinner'}))
  const canManage = !s.vaultId && (!s.teamId || !!s.canEditServers)
  const hh = hue(s.name)
  const li = h('li', { className: 'srv' + (s.id === activeServer ? ' active' : ''), draggable: !s.teamId&&!s.vaultId },
    h('span', { className: 'tile', innerHTML: icon(isShell(s) ? 'server' : 'cloud'), style: `background: linear-gradient(135deg, hsl(${hh} 75% 58%), hsl(${(hh + 45) % 360} 75% 48%))` }),
    h('div', { className: 'txt' }, h('span', { className: 'name', textContent: s.name }, ...(typeof activeTunnels === 'function' && activeTunnels(s.id) ? [h('span', { className: 'srv-tunnels', innerHTML: icon('tunnel'), title: t('tun.badge', { n: activeTunnels(s.id) }) })] : [])), h('span', { className: 'host', textContent: isShell(s) ? `${s.user}@${s.host}${s.port !== 22 ? ':' + s.port : ''}` : serverTarget(s) })),
    ...(!s.teamId&&!s.vaultId ? [starBtn(s.favorite, () => setFavorite(s, !s.favorite))] : []),
    h('button', { className: 'ib edit', innerHTML: icon('pencil'), disabled:!canManage&&!s.vaultId, title: t(s.vaultId?'vault.edit_server':canManage?'srv.edit_tip':'team.permissions'), onclick: e => { e.stopPropagation(); s.vaultId?editVaultServer(s):serverForm(s) } }))
  li.dataset.testid = 'server-row'
  li.querySelector('.name').dataset.testid = 'server-name'
  if(typeof connectionExtraLabel==='function'){const label=connectionExtraLabel(s);if(label)li.querySelector('.txt').append(h('small',{className:'srv-connection-label',textContent:label,title:label}))}
  // a double-click is one click: the second click of it (detail 2) opens nothing more
  li.onclick = e => { if (e.detail <= 1 && !e.target.closest('button')) openFiles(s) }
  li.tabIndex = 0
  li.onkeydown = e => { if (e.key === 'Enter' && e.target === li) openFiles(s) }
  li.oncontextmenu = e => {
    e.preventDefault()
    menu(e.clientX, e.clientY, [
      { label: t('srv.open'), icon: 'folder', fn: () => openFiles(s) },
      ...(isShell(s) ? [{ label: t('srv.terminal'), icon: 'terminal', fn: () => openFiles(s, { terminal: true }) },
        { label: t('qa.menu'), icon: 'zap', children: async () => serverActionsMenu(s) }] : []),
      '-',
      ...(!s.teamId&&!s.vaultId ? [{ label: t(s.favorite ? 'fav.remove' : 'fav.add'), icon: 'star', fn: () => setFavorite(s, !s.favorite) }] : []),
      ...(canManage && groups.some(g=>(g.teamId||'')===(s.teamId||'')) ? [{ label: t('f.group'), icon: 'folder', children: async () => [{ label: t('f.group_none'), checked: !groupOf(s), fn: () => moveToGroup(s, '') }, ...groups.filter(g=>(g.teamId||'')===(s.teamId||'')).map(g => ({ label: g.name, checked: s.group === g.id, fn: () => moveToGroup(s, g.id) }))] }] : []),
      '-',
      ...(canManage ? [{ label: t('srv.edit'), icon: 'pencil', fn: () => serverForm(s) }] : []),
      ...(s.teamId?[{label:t('history.title'),icon:'server',fn:()=>showServerHistory(s)}]:[]),
      ...(!s.vaultId?[{ label: t('srv.duplicate'), icon: 'copy', fn: () => serverForm(s, { duplicate: true }) }]:[{label:t('vault.edit_server'),icon:'pencil',fn:()=>editVaultServer(s)},{label:t('vault.unpin'),icon:'trash',fn:async()=>{if(confirm(t('vault.confirm_unpin'))){servers=await api.invoke('vaults:unpin',s.id);renderServers()}}}]),
      ...(canManage ? [{ label: t('srv.delete'), icon: 'trash', danger: true, fn: async () => { if (confirm(t('srv.confirm_delete', { name: s.name }))) { await deleteServerWithProgress(s) } } }] : []),
    ])
  }
  li.ondragstart = e => { dragId = s.id; dragGroup = null; e.dataTransfer.effectAllowed = 'move' }
  li.ondragend = () => { dragId = null }
  li.ondragover = e => { if (dragId) { e.preventDefault(); li.classList.add('over') } }
  li.ondragleave = () => li.classList.remove('over')
  li.ondrop = async e => {
    e.preventDefault()
    e.stopPropagation()
    li.classList.remove('over')
    if (!dragId || dragId === s.id) return
    const dragged = servers.find(x => x.id === dragId)
    if(s.teamId||s.vaultId||dragged?.teamId)return
    const ids = servers.map(x => x.id)
    ids.splice(ids.indexOf(s.id), 0, ...ids.splice(ids.indexOf(dragId), 1))
    servers = await api.invoke('servers:reorder', ids)
    // déposé sur un serveur d'un autre groupe : il rejoint ce groupe
    if ((dragged.group || '') !== (s.group || '')) servers = await api.invoke('servers:update', dragId, { group: s.group || '' })
    renderServers()
  }
  return li
}

function groupRow(g, count, q) {
  const collapsed = g.collapsed && !q // une recherche déplie les groupes pour montrer les résultats
  const li = h('li', { className: 'grp' + (collapsed ? ' collapsed' : ''), draggable: !g.teamId },
    h('span', { className: 'chev', innerHTML: icon('chevron-right') }),
    h('span', { className: 'gname', textContent: g.name }),
    h('span', { className: 'gcount', textContent: String(count) }),
    starBtn(g.favorite, () => setGroupFav(g, !g.favorite)),
    h('button', { className: 'ib edit', innerHTML: icon('pencil'), title: t('grp.rename'), disabled:!!g.teamId&&!g.canEditServers, onclick: e => { e.stopPropagation(); groupForm(g) } }))
  li.title = t('grp.collapse')
  li.onclick = async () => { groups = await api.invoke('groups:update', g.id, { collapsed: !g.collapsed }); renderServers() }
  li.oncontextmenu = e => {
    e.preventDefault()
    menu(e.clientX, e.clientY, [
      { label: t(g.favorite ? 'fav.remove' : 'fav.add'), icon: 'star', fn: () => setGroupFav(g, !g.favorite) },
      ...(!g.teamId||g.canEditServers?[{ label: t('grp.rename'), icon: 'pencil', fn: () => groupForm(g) },{ label: t('grp.delete'), icon: 'trash', danger: true, fn: () => deleteGroup(g) }]:[]),
    ])
  }
  li.ondragstart = e => { dragGroup = g.id; dragId = null; e.dataTransfer.effectAllowed = 'move' }
  li.ondragend = () => { dragGroup = null }
  li.ondragover = e => { if (dragId || (dragGroup && dragGroup !== g.id)) { e.preventDefault(); li.classList.add('over') } }
  li.ondragleave = () => li.classList.remove('over')
  li.ondrop = async e => {
    e.preventDefault()
    li.classList.remove('over')
    if (dragId) return moveToGroup(servers.find(x => x.id === dragId), g.id) // un serveur déposé sur un groupe y entre
    if (dragGroup && dragGroup !== g.id) {
      const ids = groups.map(x => x.id)
      ids.splice(ids.indexOf(g.id), 0, ...ids.splice(ids.indexOf(dragGroup), 1))
      groups = await api.invoke('groups:reorder', ids)
      renderServers()
    }
  }
  return li
}

// Liste : favoris (groupes puis serveurs) en tête, puis groupes, puis serveurs sans groupe. Le filtre de recherche agit en direct.
function renderServers() {
  const ul = $('#servers')
  ul.replaceChildren()
  const activeServer = tabs.find(tb => tb.id === activeId)?.server.id
  const q = srvQuery.trim().toLowerCase()
  const has = (x, str) => String(str||'').toLowerCase().includes(x)
  const srvMatch = s => !q || [s.name, s.host, s.user, s.vaultName||'', s.website||'',s.downloadDir||'',...(s.tags||[]), groupOf(s)?.name || ''].some(x => has(q, x))
  const grpMatch = g => !!q && has(q, g.name)
  const localServers=servers.filter(s=>!s.teamId&&!s.vaultId)
  const sharedServers=servers.filter(s=>s.teamId)
  if(sharedServers.length&&localServers.length)ul.append(h('li',{className:'sep-label plain'},h('span',{textContent:t('team.local_list')})))
  const inGroup = g => localServers.filter(s => s.group === g.id)
  const visibleIn = g => (grpMatch(g) ? inGroup(g) : inGroup(g).filter(srvMatch))
  const showGroup = g => !q || grpMatch(g) || visibleIn(g).length > 0

  const pushGroup = g => {
    // les serveurs favoris d'un groupe non favori remontent dans « Favoris » : on ne les répète pas ici
    const kids = visibleIn(g).filter(s => g.favorite || !s.favorite)
    ul.append(groupRow(g, kids.length, q))
    if (!g.collapsed || q) kids.forEach(s => { const li = serverRow(s, activeServer); li.classList.add('in-group'); ul.append(li) })
  }

  const favGroups = groups.filter(g => !g.teamId && g.favorite && showGroup(g))
  const favServers = localServers.filter(s => s.favorite && !groupOf(s)?.favorite && srvMatch(s))
  const restGroups = groups.filter(g => !g.teamId && !g.favorite && showGroup(g))
  const loose = localServers.filter(s => !s.favorite && !groupOf(s) && srvMatch(s))

  if (favGroups.length || favServers.length) {
    ul.append(h('li', { className: 'sep-label', innerHTML: icon('star') + `<span>${t('fav.title')}</span>` }))
    favGroups.forEach(pushGroup)
    favServers.forEach(s => ul.append(serverRow(s, activeServer)))
    if (restGroups.length || loose.length) ul.append(h('li', { className: 'sep-line' }))
  }
  restGroups.forEach(pushGroup)
  if (loose.length) {
    if (groups.length) {
      const lab = h('li', { className: 'sep-label plain' }, h('span', { textContent: t('grp.none') }))
      lab.ondragover = e => { if (dragId) { e.preventDefault(); lab.classList.add('over') } }
      lab.ondragleave = () => lab.classList.remove('over')
      lab.ondrop = e => { e.preventDefault(); if (dragId) moveToGroup(servers.find(x => x.id === dragId), '') }
      ul.append(lab)
    }
    loose.forEach(s => ul.append(serverRow(s, activeServer)))
  }
  appendExtensionServers(ul,{sharedServers,srvMatch,grpMatch,q,activeServer})
  if (q && !ul.childElementCount) ul.append(h('li', { className: 'srv-empty', textContent: t('srvs.no_match') }))
  if (typeof paintImportCards === 'function') paintImportCards()
}

async function sortServers() {
  if (groups.length) groups = await api.invoke('groups:reorder', [...groups].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })).map(g => g.id))
  servers = await api.invoke('servers:reorder', [...servers].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })).map(s => s.id))
  renderServers()
}

function toggleSrvSearch(open = $('#srv-search').hidden) {
  $('#srv-search').hidden = !open
  $('#btn-search').classList.toggle('on', open)
  if (open) $('#srv-q').focus()
  else { srvQuery = ''; $('#srv-q').value = ''; renderServers() }
}
$('#btn-search').onclick = () => toggleSrvSearch()
$('#btn-group').onclick = () => groupForm()
$('#srv-q').oninput = e => { srvQuery = e.target.value; renderServers() }
$('#srv-q').onkeydown = e => { if (e.key === 'Escape') toggleSrvSearch(false) }

const importZip = () => importConfiguration()
const exportZip = () => exportConfiguration()

$('#btn-add').onclick = $('#card-add').onclick = () => serverForm()
$('#btn-sort').onclick = sortServers
$('#btn-export').onclick = $('#card-export').onclick = exportZip
$('#card-zip').onclick = importZip
$('#btn-import').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect()
  menu(r.left, r.bottom + 4, [
    { label: t('menu.import_zip'), icon: 'archive', fn: importZip },
    '-',
    ...importMenuItems(),
  ])
}
$('#btn-theme').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect()
  menu(r.left, r.top - 4, Object.keys(THEMES).map(k => ({ label: t('theme.' + k), swatch: THEMES[k], checked: k === theme, fn: () => setTheme(k) })), { up: true })
}
$('#btn-lang').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect()
  menu(r.left, r.top - 4, Object.entries(LANGS).map(([k, name]) => ({ label: name, checked: k === lang, fn: () => setLang(k) })), { up: true })
}
if ($('#btn-account')) $('#btn-account').onclick = () => openSettingsModal('account')
$('#btn-settings').onclick = () => openSettingsModal()
api.on('app:open-settings', openSettingsModal)
function setTheme(name) { theme = name; settings.theme = name; applyTheme(); api.invoke('settings:set', { theme }) }
function setLang(code) { lang = code; settings.lang = code; refreshLanguage(); api.invoke('settings:set', { lang }) }
// One setting: its title and control, then its explanation in smaller text, set apart from the next one
// (Settings, and the server's Other options). inline: a small control on the title's line.
function settingField(title, control, help, { inline = false } = {}) {
  return h('div', { className: 'setting' }, h('label', { className: inline ? 'setting-label inline-setting' : 'setting-label' }, h('span', { className: 'setting-title', textContent: title }), control), ...(help ? [settingHelp(help)] : []))
}
// An input or a select behind an icon cell, with an optional trailing button (server editor and settings).
function iconField(control, ico, trailing) {
  return h('span', { className: 'se-input' + (control.tagName === 'SELECT' ? ' is-select' : '') }, h('span', { className: 'se-ic', innerHTML: icon(ico) }), control, ...(trailing ? [trailing] : []))
}
const settingHelp = (text, cls = '') => h('p', { className: ('setting-help ' + cls).trim(), textContent: text })
function settingCheck(input, title, help) {
  return h('div', { className: 'setting' }, h('label', { className: 'check setting-label' }, input, h('span', { className: 'setting-title', textContent: title })), ...(help ? [settingHelp(help, 'in-check')] : []))
}
async function openSettingsModal(initialPage = 'general') {
  const [current, editors, currentUpdate] = await Promise.all([
    api.invoke('settings:get'),
    api.invoke('apps:list'),
    api.invoke('app:update:status'),
  ])
  updateState = currentUpdate
  const m = $('#modal')
  const close = () => { paintSettingsUpdate = () => {}; settingsActions = null; m.hidden = true; m.replaceChildren() }

  const langSel = h('select', { className: 'lsel full' }, ...Object.entries(LANGS).map(([k, label]) => h('option', { value: k, selected: k === current.lang, textContent: label })))
  const themeSel = h('select', { className: 'lsel full' }, ...Object.keys(THEMES).map(k => h('option', { value: k, selected: k === (current.theme || 'dracula'), textContent: t('theme.' + k) })))
  const configInput = h('input', { type: 'text', value: current.configPath || '', placeholder: t('settings.config_path_ph'), spellcheck: false })
  const browseConfig = h('button', { type: 'button', className: 'se-trail', textContent: t('settings.browse'), onclick: async () => { const dir = await api.invoke('settings:pick-config'); if (dir) configInput.value = dir } })
  const editorValue = current.defaultEditor || 'internal'
  const editorOptions = [['internal', t('editor.internal')], ['system', t('settings.editor_system')], ...editors.map(editor => [editor.target, editor.label])]
  if (!editorOptions.some(([value]) => value === editorValue)) editorOptions.push([editorValue, editorValue])
  editorOptions.push(['__other__', t('settings.editor_other')])
  const editorInput = h('select', { className: 'lsel full' }, ...editorOptions.map(([value, label]) => h('option', { value, textContent: label })))
  editorInput.value = editorValue
  editorInput.onchange = async () => {
    if (editorInput.value !== '__other__') return
    const target = await api.invoke('apps:pick')
    if (!target) return (editorInput.value = editorValue)
    editorInput.insertBefore(h('option', { value: target, textContent: target }), editorInput.lastElementChild)
    editorInput.value = target
  }
  const restoreInput = h('input', { type: 'checkbox', checked: !!current.restoreConnections })
  const autoDownloadInput = h('input', { type: 'checkbox', checked: !!current.autoDownload })
  const localPaneInput = h('input', { type: 'checkbox', checked: !!current.showLocalPane })
  const transfersInput = h('select', { className: 'lsel' }, ...Array.from({ length: 10 }, (_, i) => h('option', { value: String(i + 1), textContent: String(i + 1) })))
  transfersInput.value = String(current.maxTransfers || 2)
  const narrow = field => { field.classList.add('se-input-narrow'); return field }
  const settingsPage = (name, display, ...children) => {
    const page = h('div', { className: 'settings-page se-section', style: `display: ${display}; flex-direction: column; gap: 12px;` }, ...children)
    page.dataset.page = name
    return page
  }

  // When a server opens: the general choices (each server can have its own, in its Other options)
  const autoTermInput = h('input', { type: 'checkbox', checked: !!current.autoTerminal })
  const actionSelect = key => {
    const sel = h('select', { className: 'lsel full' })
    sel.fill = () => {
      const value = sel.options.length ? sel.value : current[key] || ''
      const list = launchChoices(null).map(a => [a.id, a.name])
      if (value && !list.some(([id]) => id === value)) list.push([value, t('launch.missing')])
      sel.replaceChildren(...[['', t('launch.none')], ...list].map(([v, label]) => h('option', { value: v, textContent: label })))
      sel.value = value
    }
    sel.fill()
    return sel
  }
  const startActionInput = actionSelect('startAction'), termActionInput = actionSelect('termAction')
  const generalPage = settingsPage('general', 'flex',
    settingField(t('settings.lang'), iconField(langSel, 'globe')),
    settingField(t('settings.theme'), iconField(themeSel, 'palette')),
    ...(api.mas ? [] : [settingField(t('settings.config_path'), iconField(configInput, 'folder', browseConfig), t('settings.config_help'))]))
  const serversPage = settingsPage('servers', 'none',
    settingCheck(restoreInput, t('settings.restore_connections'), t('settings.restore_help')),
    h('b', { className: 'settings-subtitle', textContent: t('launch.title') }),
    settingCheck(autoTermInput, t('launch.auto_terminal'), t('launch.auto_terminal_help')),
    settingField(t('launch.start_action'), iconField(startActionInput, 'zap'), t('launch.start_action_help')),
    settingField(t('launch.term_action'), iconField(termActionInput, 'terminal'), t('launch.term_action_help')),
    h('div', { className: 'settings-aside', textContent: t('launch.per_server') }),
    h('div', {}, h('button', { type: 'button', className: 'chip', onclick: () => switchTab('actions') }, h('span', { innerHTML: icon('zap') }), h('span', { textContent: t('launch.see_actions') }))))
  // the general quick actions, in the same view as a server's (without running them: there is no server here)
  settingsActions = { server: null, results: [], rpanelBody: h('div', { className: 'rp-body settings-actions' }), rpanelActions: h('span', { className: 'rp-actions' }), onChange: () => { startActionInput.fill(); termActionInput.fill() } }
  paintActions(settingsActions)
  const actionsPage = settingsPage('actions', 'none',
    h('div', { className: 'settings-actions-head' }, h('div', { className: 'note', textContent: t('settings.actions_help') }), settingsActions.rpanelActions),
    settingsActions.rpanelBody)
  const explorerPage = settingsPage('explorer', 'none',
    settingCheck(localPaneInput, t('settings.local_pane'), t('settings.local_pane_help')))
  const transfersPage = settingsPage('transfers', 'none',
    settingField(t('settings.max_transfers'), narrow(iconField(transfersInput, 'sync')), t('settings.max_transfers_help')))
  const wrapInput = h('input', { type: 'checkbox', checked: !!current.editorWrap })
  const minimapInput = h('input', { type: 'checkbox', checked: current.editorMinimap !== false })
  const fontInput = h('select', { className: 'lsel' }, ...[11, 12, 13, 14, 15, 16, 18, 20].map(n => h('option', { value: String(n), textContent: n + ' px' })))
  fontInput.value = String(current.editorFontSize || 13)
  const editorPage = settingsPage('editor', 'none',
    settingField(t('settings.editor'), iconField(editorInput, 'file-code'), t('settings.editor_help')),
    h('b', { className: 'settings-subtitle', textContent: t('editor.internal') }),
    settingCheck(wrapInput, t('editor.wrap')),
    settingCheck(minimapInput, t('editor.minimap')),
    settingField(t('editor.font_size'), narrow(iconField(fontInput, 'edit'))))
  const updateSummary = h('div', { className: 'update-summary' })
  const updateNotes = h('div', { className: 'update-notes' })
  const updateButton = h('button', {
    type: 'button',
    className: 'primary',
    onclick: () => api.invoke('app:update:action').catch(e => toast(errText(e), true)),
  })
  const updatesPage = settingsPage('updates', 'none',
    // same setting, shown as "install automatically" where this copy can replace itself when Cyberdog quits
    settingCheck(autoDownloadInput,
      t(currentUpdate?.canAutoInstall ? 'settings.update_auto_install' : 'settings.auto_download'),
      t(currentUpdate?.canAutoInstall ? 'settings.update_auto_install_help' : 'settings.update_help')),
    updateSummary,
    updateNotes,
    h('div', { className: 'update-actions' }, updateButton))
  paintSettingsUpdate = () => {
    const state = updateState || { state: 'current' }
    updateSummary.textContent = state.state === 'current'
      ? t('settings.update_current', { version: $('#app-version').textContent })
      : state.state === 'error'
        ? t('settings.update_error')
        : state.state === 'downloading'
          ? t('settings.update_downloading', { percent: state.percent ?? 0 })
          : state.state === 'ready'
            ? t(state.installOnQuit ? 'settings.update_ready_quit' : 'settings.update_ready', { version: state.version })
            : t('settings.update_available', { version: state.version })
    updateNotes.hidden = !state.notes
    updateNotes.textContent = state.notes || ''
    updateButton.hidden = !['available', 'ready'].includes(state.state)
    updateButton.textContent = t(state.state === 'ready'
      ? state.mode === 'install' ? 'settings.update_install' : 'settings.update_open'
      : 'settings.update_download')
  }
  paintSettingsUpdate()

  const accountPage=settingsPage('account','none')
  let accountMounted=false
  const vaultsPage=settingsPage('vaults','none')
  let vaultsMounted=false
  const pages=[generalPage,accountPage,serversPage,actionsPage,explorerPage,transfersPage,editorPage,updatesPage,vaultsPage]
  const sections=[['general','cog','settings.tab.general'],['account','user','account.connect'],['servers','server','settings.tab.servers'],['actions','zap','bar.actions'],['explorer','folder','settings.tab.explorer'],['transfers','sync','settings.tab.transfers'],['editor','file','settings.tab.editor'],['updates','download','settings.tab.updates'],['vaults','key','settings.vaults']]
    // sections whose code is not packaged in this edition
    .filter(([name])=>!((name==='updates'&&api.mas)||(name==='vaults'&&typeof buildVaultSettings!=='function')||(name==='account'&&typeof buildAccountSettings!=='function')))
  const buttons=new Map()
  const sidebar=h('nav',{className:'settings-nav',role:'tablist',ariaLabel:t('settings.title'),ariaOrientation:'vertical'})
  const switchTab=name=>{
    for(const [key,button] of buttons){const active=key===name;button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1}
    for(const page of pages)page.style.display=page.dataset.page===name?'flex':'none'
    if(name==='account'&&!accountMounted){accountMounted=true;accountPage.append(buildAccountSettings())}
    if(name==='vaults'&&!vaultsMounted){vaultsMounted=true;vaultsPage.append(buildVaultSettings())}
  }
  for(const [name,symbol,label] of sections){
    const button=h('button',{type:'button',className:'settings-nav-item se-nav-item',role:'tab',id:'settings-tab-'+name,ariaControls:'settings-page-'+name,onclick:()=>switchTab(name)},h('span',{className:'se-sec-ic',innerHTML:icon(symbol)}),h('span',{className:'se-nav-text'},h('strong',{textContent:t(label)})))
    button.onkeydown=event=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();const index=sections.findIndex(section=>section[0]===name),next=event.key==='Home'?0:event.key==='End'?sections.length-1:(index+(event.key==='ArrowDown'?1:-1)+sections.length)%sections.length;switchTab(sections[next][0]);buttons.get(sections[next][0]).focus()}
    buttons.set(name,button);sidebar.append(button)
  }
  // each page opens with its icon, title and description, as the sections of the server editor
  for(const [name,symbol,label] of sections)pages.find(page=>page.dataset.page===name)?.prepend(h('div',{className:'se-section-head'},h('span',{className:'se-sec-ic',innerHTML:icon(symbol)}),h('div',{className:'se-head-text'},h('h4',{textContent:t(label)}),h('p',{textContent:t('settings.desc.'+name)}))))
  for(const page of pages){page.id='settings-page-'+page.dataset.page;page.setAttribute('role','tabpanel');page.setAttribute('aria-labelledby','settings-tab-'+page.dataset.page)}
  switchTab(sections.some(section=>section[0]===initialPage)?initialPage:'general')

  const save = async () => {
    try {
      const patch = {
        lang: langSel.value,
        theme: themeSel.value,
        configPath: configInput.value.trim(),
        defaultEditor: editorInput.value,
        editorWrap: wrapInput.checked,
        editorMinimap: minimapInput.checked,
        editorFontSize: +fontInput.value,
        autoDownload: autoDownloadInput.checked,
        restoreConnections: restoreInput.checked,
        showLocalPane: localPaneInput.checked,
        maxTransfers: +transfersInput.value,
        autoTerminal: autoTermInput.checked,
        startAction: startActionInput.value,
        termAction: termActionInput.value,
      }
      const configChanged = patch.configPath !== current.configPath
      if (patch.configPath && configChanged) {
        const status = await api.invoke('settings:config-status', patch.configPath)
        patch.configPath = status.path
        patch.copyConfigOnChange = !status.hasConfig && confirm(t('settings.copy_confirm'))
      }
      const next = await api.invoke('settings:set', patch)
      settings = next
      document.querySelectorAll('.js-local-btn').forEach(b => { b.hidden = !settings.showLocalPane })
      rememberConnections()
      lang = next.lang || 'en'
      theme = next.theme in THEMES ? next.theme : 'dracula'
      if (configChanged) {
        servers = await api.invoke('servers:list')
        groups = await api.invoke('groups:list')
        quickActions = await api.invoke('actions:list')
        logFavs = await api.invoke('favs:list')
        savedPaths = await api.invoke('paths:list')
        renderServers()
      }
      if (!current.autoDownload && next.autoDownload && updateState?.state === 'available') {
        api.invoke('app:update:download').catch(e => toast(errText(e), true))
      }
      applyTheme(); refreshLanguage(); if (typeof refreshEditorOptions === 'function') refreshEditorOptions(); close()
    } catch (e) {
      toast(errText(e), true)
    }
  }

  const content=h('section',{className:'card settings-card',role:'dialog',ariaModal:'true',ariaLabel:t('settings.title'),onkeydown:event=>{if(event.key==='Escape'){event.stopPropagation();close()}}},
    h('div',{className:'settings-head'},h('div',{className:'se-head-icon',innerHTML:icon('cog')}),h('div',{className:'server-editor-title'},h('h3',{textContent:t('settings.title')}),h('small',{textContent:t('settings.subtitle')})),h('button',{type:'button',className:'ib',innerHTML:icon('x'),title:t('btn.cancel'),ariaLabel:t('btn.cancel'),onclick:close})),
    h('div',{className:'settings-layout'},sidebar,h('div',{className:'settings-panels'},...pages)),
    h('div',{className:'btns'},h('button',{type:'button',textContent:t('btn.cancel'),onclick:close}),h('button',{type:'button',className:'primary settings-save',onclick:save},h('span',{innerHTML:icon('save')}),h('span',{textContent:t('btn.save')}))))

  m.hidden = false
  m.replaceChildren(content)
  m.onmousedown = e => { if (e.target === m) close() }
}

// ---------- Onglets ----------
function renderTabs() {
  $('#tabs').replaceChildren(...tabs.map(tb => h('div', { className: 'tab' + (tb.id === activeId ? ' active' : ''), title: tb.server.name+(typeof connectionExtraLabel==='function'?' · '+connectionExtraLabel(tb.server):''), onclick: () => activate(tb.id), onauxclick: e => { if (e.button === 1) closeTab(tb.id) } },
    h('span', { innerHTML: icon(tb.kind === 'localterm' ? 'terminal' : tb.kind === 'whatsnew' ? 'sparkles' : 'folder'), style: 'display:inline-flex' }),
    h('span', { className: 't', textContent: tb.server.name }),
    h('span', { className: 'x', innerHTML: icon('x'), onclick: e => { e.stopPropagation(); closeTab(tb.id) } }))))
}

function activate(id) {
  activeId = id
  tabs.forEach(tb => (tb.el.hidden = tb.id !== id))
  $('#empty').hidden = tabs.length > 0
  renderTabs()
  renderServers()
  const shown = tabs.find(tb => tb.id === id)
  if (shown) fitTerms(shown)
  syncPanels()
}

function closeTab(id) {
  const i = tabs.findIndex(tb => tb.id === id)
  const tb = tabs[i]
  if (typeof editorBeforeClose === 'function' && !editorBeforeClose(tb)) return
  tb.closed = true
  cancelBastionConnection(tb.server.id)
  if (tb.connId) api.invoke('conn:close', tb.connId)
  for (const p of tb.panes) if (p.localPane && p.connId) api.invoke('conn:close', p.connId)
  closeTerminal(tb)
  pollStop(tb)
  leavePanel(tb)
  tb.el.remove()
  tabs.splice(i, 1)
  rememberConnections()
  activate(activeId === id ? tabs[Math.min(i, tabs.length - 1)]?.id : activeId)
}

function addTab(tb) {
  tabs.push(tb)
  rememberConnections()
  $('#panes').append(tb.el)
  activate(tb.id)
}

api.on('conn:closed', id => {
  if (termClosed(id)) return
  const tb = tabs.find(x => x.connId === id)
  if (tb) tb.connId = null
})
// a file edited from Cyberdog was sent back: refresh the panes showing its folder so size and date are current
api.on('sftp:changed', (id, dir, name) => tabs.forEach(tb => tb.panes.forEach(p => {
  if (p.connId !== id || p.path !== dir || p.explorer.classList.contains('loading')) return
  if (p.sel.size === 1 && p.sel.has(name)) p.pendingSelect = name
  load(p, dir, false, true)
})))
api.on('term:data', (id, d) => termPanes.get(id)?.term.write(d))

// ---------- Terminals (bottom of a server tab, or the whole of a local terminal tab) ----------
// A tab holds one or more terminal panes side by side: shells of its server (one SSH session each) and/or shells of
// this computer. tab.term / tab.termId stay the focused pane, so the panels that type into "the" terminal keep working.
const termPanes = new Map() // session id -> pane
let localTermAvailable = false
api.invoke('lterm:available').then(v => {
  localTermAvailable = !!v
  const b = $('#btn-localterm')
  if (b) { b.hidden = !v; b.onclick = openLocalTerminal }
  tabs.forEach(tb => tb.terms && paintTermHead(tb))
}).catch(() => {})

function buildTermDock(tab, resizable) {
  tab.terms = []
  tab.termBody = h('div', { className: 'term-body' })
  tab.termTitle = h('span', { className: 'term-title' })
  tab.termTools = h('span', { className: 'term-tools' })
  const top = []
  if (resizable) {
    const splitter = h('div', { className: 'splitter' })
    dragResize(splitter, { axis: 'y', dir: -1, min: 120, max: () => tab.wsMain.offsetHeight - 160, get: () => tab.termWrap.offsetHeight, set: v => (tab.termWrap.style.height = v + 'px'), done: () => fitTerms(tab) })
    top.push(splitter)
  }
  tab.termWrap = h('div', { className: 'term-wrap' + (resizable ? '' : ' full'), hidden: resizable }, ...top,
    h('div', { className: 'term-head' }, tab.termTitle, tab.termTools), tab.termBody)
}
const fitTerms = tab => { for (const p of tab.terms || []) if (p.screen.offsetParent) p.fit.fit() }
const paneAlive = (tab, pane, id) => !tab.closed && tab.terms.includes(pane) && pane.id === id
const toolButton = (name, key, fn, cls) => { const b = ib(name, key, fn, cls); b.title = t(key); return b }

function focusPane(tab, pane) {
  tab.termPane = pane || null
  tab.term = pane?.term || null
  tab.termId = pane?.id || null
  for (const p of tab.terms) p.el.classList.toggle('focused', p === pane && tab.terms.length > 1)
}
function paneLabel(tab, p) { return p.kind === 'local' ? t('lterm.title') + (p.shell ? ' · ' + p.shell : '') : serverTarget(tab.server) }
function paintTermHead(tab) {
  const many = tab.terms.length > 1
  if (!many) tab.broadcast = false
  tab.termTitle.textContent = tab.kind === 'localterm' ? t('lterm.title') : `${t('term.title')} — ${serverTarget(tab.server)}`
  tab.termTools.replaceChildren(
    ...(isShell(tab.server) ? [toolButton('term-add', 'term.split_ssh', () => openTerminal(tab, { kind: 'ssh', split: true }))] : []),
    ...(localTermAvailable ? [toolButton('split-local', 'term.split_local', () => openTerminal(tab, { kind: 'local', split: true }))] : []),
    ...(many ? [toolButton('broadcast', tab.broadcast ? 'term.broadcast_off' : 'term.broadcast_on', () => { tab.broadcast = !tab.broadcast; paintTermHead(tab); tab.term?.focus() }, tab.broadcast ? 'on' : '')] : []),
    toolButton('x', tab.kind === 'localterm' ? 'kb.close_tab' : 'term.close', () => (tab.kind === 'localterm' ? closeTab(tab.id) : closeTerminal(tab))))
  tab.termWrap.classList.toggle('broadcast', !!tab.broadcast)
  for (const p of tab.terms) { p.head.hidden = !many; p.label.textContent = paneLabel(tab, p) }
}
// Panes share the width; a separator moves the border between its two neighbours.
function layoutTerms(tab) {
  const kids = []
  tab.terms.forEach((p, i) => {
    if (i) {
      const left = tab.terms[i - 1], sep = h('div', { className: 'term-sep' })
      dragResize(sep, {
        axis: 'x', min: 140,
        max: () => left.el.offsetWidth + p.el.offsetWidth - 140,
        get: () => { for (const x of tab.terms) x.el.style.flexGrow = x.el.offsetWidth; sep.total = left.el.offsetWidth + p.el.offsetWidth; return left.el.offsetWidth },
        set: v => { left.el.style.flexGrow = v; p.el.style.flexGrow = sep.total - v },
        done: () => fitTerms(tab),
      })
      kids.push(sep)
    }
    kids.push(p.el)
  })
  tab.termBody.replaceChildren(...kids)
}

// kind: 'ssh' (a shell of the tab's server) or 'local' (a shell of this computer); split: add a pane beside the others
async function openTerminal(tab, { kind, split = false } = {}) {
  if (tab.term && !split) return tab.term.focus()
  kind ||= tab.kind !== 'localterm' && isShell(tab.server) ? 'ssh' : 'local'
  if (kind === 'local' && !localTermAvailable) return toast(t('lterm.unavailable'), true)
  const term = new Terminal({ fontFamily: 'Menlo, Consolas, "Cascadia Mono", monospace', fontSize: 13, cursorBlink: true, theme: termTheme() })
  const fit = new FitAddon.FitAddon()
  term.loadAddon(fit)
  const pane = { id: uid(), kind, term, fit, closed: false }
  pane.label = h('span', { className: 'term-pane-label' })
  pane.head = h('div', { className: 'term-pane-head', hidden: true }, pane.label, toolButton('x', 'term.close_pane', () => closeTermPane(tab, pane)))
  pane.screen = h('div', { className: 'term-screen' })
  pane.el = h('div', { className: 'term-pane' }, pane.head, pane.screen)
  pane.el.addEventListener('mousedown', () => focusPane(tab, pane))
  tab.terms.push(pane)
  termPanes.set(pane.id, pane)
  for (const p of tab.terms) p.el.style.flexGrow = ''
  layoutTerms(tab)
  tab.termWrap.hidden = false
  focusPane(tab, pane)
  paintTermHead(tab)
  rememberConnections()
  updateBar(tab)
  term.open(pane.screen)
  fit.fit()
  pane.ro = new ResizeObserver(() => pane.screen.offsetParent && fit.fit())
  pane.ro.observe(pane.screen)
  term.onData(d => typeIn(tab, pane, d))
  term.onResize(({ cols, rows }) => api.send('term:resize', pane.id, cols, rows))
  term.textarea?.addEventListener('focus', () => focusPane(tab, pane))
  term.focus()
  await startPane(tab, pane)
}

async function startPane(tab, pane) {
  const { term } = pane, id = pane.id
  pane.closed = false
  if (pane.kind === 'local') {
    try {
      const r = await api.invoke('lterm:open', id, term.cols, term.rows)
      if (!paneAlive(tab, pane, id)) { api.invoke('conn:close', id); return }
      pane.shell = r?.shell
      paintTermHead(tab)
      pane.fit.fit()
      api.send('term:resize', id, term.cols, term.rows)
    } catch (e) {
      if (!paneAlive(tab, pane, id)) return
      pane.closed = true
      term.write(`\x1b[31m${errText(e)}\x1b[0m\r\n`)
    }
    return
  }
  const { server } = tab
  term.write(t('term.connecting', { target: `${server.user}@${server.host}` }) + '\r\n')
  for (;;) {
    try {
      await api.invoke('term:open', id, server.id, term.cols, term.rows, tab.active?.path || undefined)
      if (!paneAlive(tab, pane, id)) { api.invoke('conn:close', id); return }
      pane.fit.fit()
      api.send('term:resize', id, term.cols, term.rows)
      typeTermAction(tab, pane)
      break
    } catch (e) {
      if (!paneAlive(tab, pane, id)) return
      if (await unlockServerKey(server, e)) continue
      if (AUTH_FAIL.test(e.message) && (await askPassword(server))) continue
      pane.closed = true
      term.write(`\x1b[31m${errText(e)}\x1b[0m\r\n\x1b[2m${t('term.reconnect_hint')}\x1b[0m\r\n`)
      break
    }
  }
}

// What is typed goes to the pane, or to every open pane of the tab while broadcasting.
// In a pane whose session ended, Enter starts a new one.
function typeIn(tab, pane, d) {
  if (pane.closed) { if (d === '\r') reconnectPane(tab, pane); return }
  for (const p of tab.broadcast ? tab.terms.filter(x => !x.closed) : [pane]) api.send('term:write', p.id, d)
}
function reconnectPane(tab, pane) {
  termPanes.delete(pane.id)
  pane.id = uid()
  termPanes.set(pane.id, pane)
  if (tab.termPane === pane) focusPane(tab, pane)
  pane.term.write('\r\n')
  startPane(tab, pane)
}
// conn:closed of a terminal session -> true
function termClosed(id) {
  const pane = termPanes.get(id)
  if (!pane) return false
  if (!pane.closed) {
    pane.closed = true
    pane.term.write(`\r\n\x1b[31m${t('term.closed')}\x1b[0m\r\n\x1b[2m${t('term.reconnect_hint')}\x1b[0m\r\n`)
  }
  return true
}

function closeTermPane(tab, pane) {
  if (!tab.terms.includes(pane)) return
  termPanes.delete(pane.id)
  api.invoke('conn:close', pane.id)
  pane.ro?.disconnect()
  pane.term.dispose()
  pane.el.remove()
  tab.terms = tab.terms.filter(p => p !== pane)
  if (!tab.terms.length) {
    focusPane(tab, null)
    if (tab.kind === 'localterm' && !tab.closed) return closeTab(tab.id)
    tab.termWrap.hidden = true
  } else {
    for (const p of tab.terms) p.el.style.flexGrow = ''
    layoutTerms(tab)
    focusPane(tab, tab.terms.includes(tab.termPane) ? tab.termPane : tab.terms[tab.terms.length - 1])
    tab.term.focus()
  }
  paintTermHead(tab)
  rememberConnections()
  updateBar(tab)
}
function closeTerminal(tab) { for (const p of [...(tab.terms || [])]) closeTermPane(tab, p) }
const toggleTerminal = tab => (tab.term ? closeTerminal(tab) : openTerminal(tab))

// A tab with only terminals of this computer, without any server.
function openLocalTerminal() {
  if (!localTermAvailable) return toast(t('lterm.unavailable'), true)
  const tab = { id: uid(), kind: 'localterm', server: { id: 'local-terminal', type: 'local', name: t('lterm.title') }, panes: [], panel: null, term: null, termId: null }
  buildTermDock(tab, false)
  tab.el = h('div', { className: 'pane ws localterm' }, tab.termWrap)
  addTab(tab)
  tab.termWrap.hidden = false
  paintTermHead(tab)
  openTerminal(tab, { kind: 'local' })
  return tab
}

// ---------- Panneau de droite (un seul à la fois) ----------
// Les fonctions render*/leave* vivent dans panels.js et ops.js (chargés après ce fichier).
const PANELS = {
  dashboard: { title: 'dash.title', render: t => renderDashboard(t) },
  processes: { title: 'proc.title', render: t => renderProcesses(t), leave: t => leaveProcesses(t) },
  services: { title: 'svc.title', render: t => renderServices(t) },
  schedules: { title: 'cron.title', render: t => renderSchedules(t), leave: t => leaveSchedules(t) },
  logs: { title: 'log.title', render: t => renderLogs(t), leave: t => leaveLogs(t) },
  docker: { title: 'docker.title', render: t => renderDocker(t), leave: t => leaveDocker(t) },
  kube: { title: 'kube.title', render: t => renderKube(t), leave: t => leaveKube(t) },
  databases: { title: 'db.title', render: t => renderDatabases(t), leave: t => leaveDatabases(t) },
  certificates: { title: 'cert.title', render: t => renderCertificates(t) },
  keys: { title: 'keys.title', render: t => renderKeys(t) },
  paths: { title: 'paths.title', render: t => renderPaths(t) },
  sync: { title: 'sync.title', render: t => renderSync(t) },
  actions: { title: 'qa.title', render: t => renderActions(t) },
  tunnels: { title: 'tun.title', render: t => renderTunnels(t) },
}
const BAR = [['term', 'terminal', 'bar.terminal'], ['dashboard', 'activity', 'bar.dashboard'], ['processes', 'processes', 'proc.title'], ['services', 'cog', 'bar.services'], ['schedules', 'clock', 'cron.title'], ['logs', 'scroll', 'bar.logs'], ['docker', 'box', 'docker.title'], ['kube', 'kube', 'kube.title'], ['databases', 'database', 'db.title'], ['certificates', 'shield', 'cert.title'], ['keys', 'key', 'keys.title'], ['tunnels', 'tunnel', 'tun.title'], ['paths', 'bookmark', 'bar.paths'], ['sync', 'sync', 'bar.sync'], ['actions', 'zap', 'bar.actions']]
  // views whose code is not packaged in this edition
  .filter(([id]) => id !== 'tunnels' || typeof renderTunnels === 'function')

// The bar can be customized (order, hidden views): one layout for every server, kept in localStorage.
// A view missing from the saved order (added by an update) keeps its default place.
const BAR_KEY = 'cyberdog.rbarLayout'
let barLayout = (() => { try { const v = JSON.parse(localStorage.getItem(BAR_KEY)); return { order: Array.isArray(v?.order) ? v.order : [], hidden: Array.isArray(v?.hidden) ? v.hidden : [] } } catch { return { order: [], hidden: [] } } })()
let barConfig = false
const saveBarLayout = () => localStorage.setItem(BAR_KEY, JSON.stringify(barLayout))
function orderedBar() {
  // an unknown view goes right after the view that precedes it by default
  const rank = new Map()
  let last = -1
  BAR.forEach(([k]) => { const r = barLayout.order.indexOf(k); last = r >= 0 ? r : last + 0.01; rank.set(k, last) })
  return [...BAR].sort((a, b) => rank.get(a[0]) - rank.get(b[0]))
}
// Object storage / WebDAV servers have no shell: only the file explorer and saved paths make sense.
// The editor's button is there only while files are open in it (always first, not configurable)
const barFor = (server, tab) => {
  const items = orderedBar().filter(([k]) => isShell(server) || k === 'paths' || k === 'sync')
  return [...(tab?.editor?.files.length ? [['editor', 'file-code', 'editor.title']] : []), ...(barConfig ? items : items.filter(([k]) => !barLayout.hidden.includes(k)))]
}
// Drag and drop while configuring: the dragged view moves live in the bar and the others slide out of its way,
// the order is saved when it is dropped (Escape or a drop outside the bar puts it back).
let barDrag = null
function barButton(tab, key, ic, title) {
  const b = ib(ic, title, () => {
    if (!barConfig) return key === 'term' ? toggleTerminal(tab) : setPanel(tab, key)
    if (key !== 'editor') toggleBarItem(key)
  })
  b.dataset.key = key
  b.dataset.testid = 'view-button-' + key
  b.ondragstart = e => {
    if (!barConfig || key === 'editor') return e.preventDefault()
    barDrag = { key, tab, dropped: false, start: barKeysIn(tab) }
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', key)
    // the placeholder look comes after the browser took its picture of the button
    requestAnimationFrame(() => b.classList.add('dragging'))
  }
  b.ondragend = () => {
    const d = barDrag
    barDrag = null
    b.classList.remove('dragging')
    if (!d) return
    if (d.dropped) saveBarOrder(barKeysIn(d.tab))
    else tabs.forEach(tb => tb.rightBar && rebuildBar(tb))
  }
  b.ondragover = e => {
    if (!barDrag || barDrag.tab !== tab || key === 'editor') return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const moving = tab.bar[barDrag.key]
    if (moving === b) return
    const r = b.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2
    const ref = after ? b.nextSibling : b
    if (ref === moving || moving.nextSibling === ref) return
    slideBar(tab, () => tab.rightBar.insertBefore(moving, ref))
  }
  return b
}
const barKeysIn = tab => [...tab.rightBar.querySelectorAll('[data-key]')].map(x => x.dataset.key).filter(k => k !== 'editor')
// FLIP: the views keep their old place for a frame, then glide to the new one
function slideBar(tab, change) {
  const items = [...tab.rightBar.querySelectorAll('[data-key]')]
  const before = new Map(items.map(x => [x, x.getBoundingClientRect().top]))
  change()
  for (const x of items) {
    const dy = before.get(x) - x.getBoundingClientRect().top
    if (!dy) continue
    x.style.transition = 'none'
    x.style.transform = `translateY(${dy}px)`
    requestAnimationFrame(() => { x.style.transition = 'transform .16s ease'; x.style.transform = '' })
  }
}
// The bar may show only some views (servers without a shell): they take the places of the shown ones in the full order
function saveBarOrder(shown) {
  const full = orderedBar().map(([k]) => k), set = new Set(shown), next = [...shown]
  barLayout.order = full.map(k => (set.has(k) ? next.shift() : k))
  saveBarLayout()
  tabs.forEach(tb => tb.rightBar && rebuildBar(tb))
}
function toggleBarItem(key) {
  const hidden = new Set(barLayout.hidden)
  hidden.has(key) ? hidden.delete(key) : hidden.add(key)
  barLayout.hidden = [...hidden]
  saveBarLayout()
  // a view that gets hidden is closed where it is open
  if (hidden.has(key)) tabs.forEach(tb => { if (tb.panel === key) setPanel(tb, key) })
  tabs.forEach(tb => tb.rightBar && rebuildBar(tb))
}
function setBarConfig(on) {
  barConfig = on
  tabs.forEach(tb => tb.rightBar && rebuildBar(tb))
}
function resetBarLayout() {
  barLayout = { order: [], hidden: [] }
  saveBarLayout()
  tabs.forEach(tb => tb.rightBar && rebuildBar(tb))
}
function rebuildBar(tab) {
  tab.barItems = barFor(tab.server, tab)
  for (const [key, ic, title] of tab.barItems) tab.bar[key] ||= barButton(tab, key, ic, title)
  tab.barConfigBtn ||= h('button', { className: 'ib rbar-config', onclick: () => setBarConfig(!barConfig) })
  tab.barReset ||= h('button', { className: 'rbar-reset', onclick: resetBarLayout })
  tab.barHint ||= h('small', { className: 'rbar-hint dim' })
  tab.rightBar.replaceChildren(tab.barToggle, ...(barConfig ? [tab.barHint] : []), ...tab.barItems.map(([k]) => tab.bar[k]), h('span', { className: 'rbar-spacer' }), ...(barConfig ? [tab.barReset] : []), tab.barConfigBtn)
  updateBar(tab)
}

const leavePanel = tab => { if (tab.panel) PANELS[tab.panel].leave?.(tab) }
function setPanel(tab, name) {
  leavePanel(tab)
  tab.panel = tab.panel === name ? null : name
  renderPanel(tab)
  updateBar(tab)
  syncPanels()
}
function renderPanel(tab) {
  if (!tab.rpanel) return
  tab.rpanel.hidden = !tab.panel
  tab.rpanel.classList.toggle('wide', tab.panel === 'editor' || tab.panel === 'databases') // the editor has a width of its own, wider
  tab.rpanelActions.replaceChildren()
  tab.rpanelBody.replaceChildren()
  tab.rpanelBody.classList.remove('flush')
  if (!tab.panel) return
  tab.rpanelTitle.textContent = t(PANELS[tab.panel].title)
  PANELS[tab.panel].render(tab)
}
let rightBarExpanded = localStorage.getItem('cyberdog.rbarExpanded') === 'true'
function toggleRightBar() {
  rightBarExpanded = !rightBarExpanded
  localStorage.setItem('cyberdog.rbarExpanded', String(rightBarExpanded))
  tabs.forEach(updateBar)
}
function updateBar(tab) {
  if (!tab.rightBar) return tab.terms && paintTermHead(tab)
  tab.rightBar.ariaLabel = t('bar.views')
  tab.rightBar.classList.toggle('expanded', rightBarExpanded || barConfig)
  tab.rightBar.classList.toggle('config', barConfig)
  tab.barToggle.innerHTML = icon('chevron-right') + `<span class="rbar-label">${t('bar.collapse')}</span>`
  tab.barToggle.title = t(rightBarExpanded ? 'bar.collapse' : 'bar.expand')
  tab.barToggle.ariaExpanded = String(rightBarExpanded)
  for (const [key, ic, title] of tab.barItems) {
    tab.bar[key].title = t(title)
    tab.bar[key].innerHTML = (barConfig && key !== 'editor' ? `<span class="rbar-grip">${icon('grip')}</span>` : '') + icon(ic)
    tab.bar[key].append(h('span', { className: 'rbar-label', textContent: t(title) }))
    const off = barLayout.hidden.includes(key)
    tab.bar[key].draggable = barConfig && key !== 'editor'
    tab.bar[key].classList.toggle('off', barConfig && off)
    if (barConfig && key !== 'editor') tab.bar[key].append(h('span', { className: 'rbar-eye', innerHTML: icon(off ? 'eye-off' : 'eye') }))
    if (barConfig) tab.bar[key].ariaPressed = String(!off)
    else tab.bar[key].removeAttribute('aria-pressed')
  }
  if (tab.barConfigBtn) {
    tab.barConfigBtn.innerHTML = icon(barConfig ? 'check' : 'sliders') + `<span class="rbar-label">${t(barConfig ? 'bar.done' : 'bar.customize')}</span>`
    tab.barConfigBtn.title = t(barConfig ? 'bar.done' : 'bar.customize')
    tab.barConfigBtn.classList.toggle('accent', barConfig)
    tab.barReset.textContent = t('bar.reset')
    tab.barHint.textContent = t('bar.config_hint')
  }
  tab.bar.term?.classList.toggle('on', !barConfig && !!tab.term)
  for (const [key] of tab.barItems) if (key !== 'term') tab.bar[key].classList.toggle('on', !barConfig && tab.panel === key)
  paintTermHead(tab)
}

// ---------- Explorateur ----------
const COLS = [['name', 'col.name'], ['size', 'col.size'], ['mtime', 'col.modified'], ['owner', 'col.owner'], ['group', 'col.group'], ['mode', 'col.perms'], ['type', 'col.type'], ['ext', 'col.ext']]
const typeOf = e => t(e.isLink ? 'type.link' : e.isDir ? 'type.folder' : 'type.file')
const extOf = e => (!e.isDir && e.name.lastIndexOf('.') > 0 ? e.name.slice(e.name.lastIndexOf('.') + 1).toLowerCase() : '')
const permsOf = e => (e.isLink ? 'l' : e.isDir ? 'd' : '-') + [6, 3, 0].map(s => 'rwx'.split('').map((c, i) => (e.mode >> s) & (4 >> i) ? c : '-').join('')).join('')
const sizeOf = n => { let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++ } return (i ? n.toFixed(1) : n) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][i] }
const dateOf = ms => new Date(ms).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' })
const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), lang, { numeric: true, sensitivity: 'base' }))
// Largeurs de colonnes : partagées par tous les explorateurs, mémorisées localement.
// La colonne « name » reste flexible tant qu'elle n'a pas été redimensionnée.
const COL_DEFAULT = { name: 0, size: 80, mtime: 140, owner: 100, group: 100, mode: 100, type: 100, ext: 80 }
const COL_MIN = 48, NAME_MIN = 120
const NOFS_HIDDEN = new Set(['owner', 'group', 'mode'])
let colW = (() => { try { return { ...COL_DEFAULT, ...JSON.parse(localStorage.getItem('cyberdog.colWidths') || '{}') } } catch { return { ...COL_DEFAULT } } })()
function applyCols(el) {
  const keys = COLS.map(([k]) => k).filter(k => !(el.classList.contains('nofs') && NOFS_HIDDEN.has(k)))
  el.style.setProperty('--cols', keys.map(k => k === 'name' && !colW.name ? 'minmax(220px, 3fr)' : (colW[k] || COL_DEFAULT[k]) + 'px').join(' '))
  el.style.setProperty('--cols-min', keys.reduce((n, k) => n + (k === 'name' && !colW.name ? 220 : colW[k] || COL_DEFAULT[k]), 24) + 'px')
}
const applyAllCols = () => document.querySelectorAll('.explorer').forEach(applyCols)
function colResizer(k) {
  const grip = h('span', { className: 'col-rz', title: '', onclick: e => e.stopPropagation(),
    ondblclick: e => { e.stopPropagation(); colW[k] = COL_DEFAULT[k]; applyAllCols(); saveCols() } })
  grip.onmousedown = e => {
    if (e.button !== 0) return
    e.preventDefault(); e.stopPropagation()
    const cell = grip.parentElement, startX = e.clientX, startW = cell.getBoundingClientRect().width
    const rtl = getComputedStyle(cell).direction === 'rtl'
    grip.classList.add('active'); document.body.classList.add('resizing', 'resizing-x')
    const move = ev => { colW[k] = Math.round(Math.max(k === 'name' ? NAME_MIN : COL_MIN, startW + (ev.clientX - startX) * (rtl ? -1 : 1))); applyAllCols() }
    const up = () => {
      removeEventListener('mousemove', move); removeEventListener('mouseup', up)
      grip.classList.remove('active'); document.body.classList.remove('resizing', 'resizing-x'); saveCols()
    }
    addEventListener('mousemove', move); addEventListener('mouseup', up)
  }
  return grip
}
const saveCols = () => { try { localStorage.setItem('cyberdog.colWidths', JSON.stringify(colW)) } catch {} }
const nameCell = (iconHtml, kind, text) => h('div', { className: 'nm' }, h('span', { className: 'fi ic-' + kind, innerHTML: iconHtml }), h('span', { className: 'nt', textContent: text }))

// la connexion SFTP est partagée par tout l'onglet : on l'écrit toujours sur l'onglet racine, jamais sur un volet
async function ensure(tab) {
  if (tab.localPane) { // the local pane has a connection of its own
    if (tab.connId) return
    if (tab.connecting) return tab.connecting
    tab.connecting = (async () => { const r = await api.invoke('files:openLocal'); tab.connId = r.id; tab.home = r.home })()
    try { await tab.connecting } finally { tab.connecting = null }
    return
  }
  const T = tab.root || tab
  if (T.connId) return
  if (T.connecting) return T.connecting
  T.connecting = (async () => {
    let r
    for (;;) {
      try { r = await api.invoke('files:open', T.server.id); break }
      catch (e) { if (T.closed || !(await unlockServerKey(T.server, e))) throw e }
    }
    if (T.closed) { await api.invoke('conn:close', r.id); throw new Error(t('term.closed')) }
    T.connId = r.id
    T.home = r.home
  })()
  try { await T.connecting } finally { T.connecting = null }
}

// known : `p` is a folder Cyberdog already listed (row, '..', back, refresh), so the server skips realpath + stat
async function load(tab, p, push = true, known = false) {
  tab.explorer.classList.add('loading')
  try {
    await ensure(tab)
    const r = await api.invoke('sftp:list', tab.connId, p ?? tab.home, known && p != null)
    if (push && tab.path && tab.path !== r.path) tab.hist.push(tab.path)
    if (r.selected) tab.pendingSelect = r.selected
    Object.assign(tab, { path: r.path, entries: r.entries, sel: new Set(), last: null, error: null })
    rememberConnections()
    if (!tab.localPane && (tab.root || tab).panes?.[0] === tab) rememberFolder(tab.server, r.path) // the main explorer of the tab
  } catch (e) {
    tab.pendingSelect = null
    if (AUTH_FAIL.test(e.message) && !tab.connId && (await askPassword(tab.server))) return load(tab, p, push, known)
    if (tab.path) toast(errText(e), true)
    else tab.error = errText(e)
  } finally {
    tab.explorer.classList.remove('loading')
  }
  draw(tab)
}

// exécute une action distante puis rafraîchit
async function act(tab, fn, refresh = true) {
  try { await ensure(tab); await fn(); if (refresh) await load(tab, tab.path, false, true) } catch (e) { toast(errText(e), true) }
}

function updateStatus(tab) {
  paintTransfers()
  const n = tab.sel.size, hidden = tab.entries.length - (tab.view?.length ?? tab.entries.length)
  tab.statusL.textContent = t('ex.items', { n: tab.entries.length - hidden }) + (hidden > 0 ? ' · ' + t('filter.count', { n: hidden }) : '') + (n ? ' · ' + t('ex.selected', { n }) : '')
}

function draw(tab) {
  if (document.activeElement !== tab.pathInput) tab.pathInput.value = tab.path || ''
  if (tab.crumbsFor !== tab.path) paintCrumbs(tab)
  tab.back.disabled = !tab.hist.length
  tab.statusR.textContent = serverTarget(tab.server)
  const { key, dir } = tab.sort
  const val = e => (key === 'type' ? typeOf(e) : key === 'ext' ? extOf(e) : e[key])
  tab.view = fileTools.apply(tab.entries, fileFilter).sort((a, b) => b.isDir - a.isDir || cmp(val(a), val(b)) * dir)
  // the selection never keeps rows the filter hides
  if (tab.sel.size) { const shown = new Set(tab.view.map(x => x.name)); for (const name of tab.sel) if (!shown.has(name)) tab.sel.delete(name) }
  applyCols(tab.explorer)
  tab.head.replaceChildren(...COLS.map(([k, label]) => h('div', { onclick: () => { tab.sort = { key: k, dir: k === key ? -dir : 1 }; draw(tab) } },
    h('span', { className: 'hl', textContent: t(label) }), h('span', { innerHTML: k === key ? icon(dir > 0 ? 'chevron-up' : 'chevron-down') : '', style: 'display:inline-flex' }), colResizer(k))))
  tab.body.replaceChildren()
  if (tab.error) {
    tab.body.append(h('div', { className: 'msg err' }, tab.error, h('br'), h('br'), h('button', { textContent: t('btn.retry'), onclick: () => load(tab, null, false) })))
    return updateStatus(tab)
  }
  if (tab.path && tab.path !== '/') {
    const up = h('div', { className: 'row', ondblclick: () => load(tab, join(tab.path, '..'), true, true) }, nameCell(icon('up'), 'up', '..'))
    dropTarget(tab, up, parentOf(tab.path))
    tab.body.append(up)
  }
  tab.rowEls = tab.view.map((e, i) => {
    const fi = fileIcon(e, extOf(e))
    const row = h('div', { className: 'row' },
      nameCell(icon(fi.name), fi.kind, e.name),
      h('div', { className: 'dim', textContent: e.isDir ? '—' : sizeOf(e.size) }),
      h('div', { className: 'dim', textContent: e.mtime ? dateOf(e.mtime) : '—' }),
      h('div', { textContent: e.owner }),
      h('div', { textContent: e.group }),
      h('div', { className: 'mono', textContent: permsOf(e) }),
      h('div', { className: 'dim', textContent: typeOf(e) }),
      h('div', { className: 'dim', textContent: extOf(e) }))
    row.dataset.name = e.name
    row.dataset.testid = 'file-row'
    row.querySelector('.nt').dataset.testid = 'file-name'
    row.onclick = ev => {
      if (ev.shiftKey && tab.last != null) {
        const [a, b] = [tab.last, i].sort((x, y) => x - y)
        tab.sel = new Set(tab.view.slice(a, b + 1).map(x => x.name))
      } else if (ev.metaKey || ev.ctrlKey) {
        tab.sel.has(e.name) ? tab.sel.delete(e.name) : tab.sel.add(e.name)
        tab.last = i
      } else {
        tab.sel = new Set([e.name])
        tab.last = i
      }
      paintSel(tab)
      // a second click on the name of the selected item renames it (unless it turns into a double-click)
      clearTimeout(tab.renameTimer)
      if (tab.renameArmed === e.name && ev.detail === 1) tab.renameTimer = setTimeout(() => { if (tab.sel.size === 1 && tab.sel.has(e.name)) renameItem(tab, e) }, 550)
      tab.renameArmed = null
    }
    row.ondblclick = () => { clearTimeout(tab.renameTimer); return e.isDir ? load(tab, join(tab.path, e.name), true, true) : openFile(tab, join(tab.path, e.name)) }
    // glisser : copies locales préparées après 120 ms d'appui (Finder), déplacement / copie directs dans Cyberdog
    row.draggable = true
    row.onmousedown = ev => {
      if (ev.button !== 0) return
      // already the only selected item, and the press is on its name: the click may rename it
      tab.renameArmed = !ev.shiftKey && !ev.metaKey && !ev.ctrlKey && !ev.altKey && tab.sel.size === 1 && tab.sel.has(e.name) && ev.target.closest('.nt') ? e.name : null
      clearTimeout(tab.dragTimer); tab.dragTimer = setTimeout(() => prepareDrag(tab, e), 120)
    }
    row.onmouseup = () => clearTimeout(tab.dragTimer)
    row.ondragstart = ev => { clearTimeout(tab.renameTimer); tab.renameArmed = null; startRowDrag(tab, e, ev) }
    if (e.isDir) dropTarget(tab, row, join(tab.path, e.name))
    return row
  })
  tab.body.append(...tab.rowEls)
  if (!tab.entries.length) { const empty = h('div', { className: 'msg', textContent: t('ex.empty') }); empty.dataset.testid = 'explorer-empty'; tab.body.append(empty) }
  else if (!tab.view.length) tab.body.append(h('div', { className: 'msg', textContent: t('filter.all_hidden') }))
  paintSel(tab)
  paintCut()
  if (tab.filterBox && !tab.filterBox.hidden) paintFilterBox(tab)
  if (tab.pendingSelect) {
    const i = tab.view.findIndex(x => x.name === tab.pendingSelect)
    tab.pendingSelect = null
    if (i >= 0) { tab.sel = new Set([tab.view[i].name]); tab.last = i; paintSel(tab); tab.rowEls[i].scrollIntoView({ block: 'center' }) }
  }
}

function prepareDrag(tab, e) {
  const names = tab.sel.has(e.name) ? [...tab.sel] : [e.name]
  const key = tab.path + '\0' + names.join('\0')
  if (tab.dragPrep?.key === key) return tab.dragPrep
  const prep = { key, files: null }
  prep.promise = api.invoke('drag:prepare', tab.connId, names.map(n => join(tab.path, n)))
    .then(f => (prep.files = f))
    .catch(() => { tab.dragPrep = null }) // too big for the Finder: the drag stays inside Cyberdog
  tab.dragPrep = prep
  return prep
}

function paintSel(tab) {
  tab.rowEls?.forEach(r => r.classList.toggle('sel', tab.sel.has(r.dataset.name)))
  updateStatus(tab)
}

// A file opens in the editor chosen in Settings (the internal one by default)
function openFile(ex, path) {
  if (!settings.defaultEditor || settings.defaultEditor === 'internal') return openInEditor(ex, path)
  const editor = settings.defaultEditor !== 'system' ? settings.defaultEditor : undefined
  return act(ex, () => api.invoke('sftp:edit', ex.connId, path, editor), false)
}

// Rename dialog (F2, right-click, or a second click on the name of the selected item)
async function renameItem(tab, entry) {
  clearTimeout(tab.renameTimer)
  const asked = modal(t('ctx.rename'), [{ name: 'name', label: t('dlg.new_name'), value: entry.name }], t('btn.rename'))
  // the name is selected without its extension, as in the Finder
  const dot = entry.isDir ? -1 : entry.name.lastIndexOf('.')
  if (dot > 0) $('#modal input')?.setSelectionRange(0, dot)
  const v = await asked
  const name = v?.name.trim()
  if (name && name !== entry.name) act(tab, () => api.invoke('sftp:rename', tab.connId, join(tab.path, entry.name), join(tab.path, name)))
}

async function newItem(tab, kind) {
  const title = t(kind === 'dir' ? 'tb.new_folder' : 'tb.new_file')
  const v = await modal(title, [{ name: 'name', label: t('dlg.name') }], t('btn.create'))
  const name = v?.name.trim()
  if (name) act(tab, () => api.invoke(kind === 'dir' ? 'sftp:mkdir' : 'sftp:touch', tab.connId, join(tab.path, name)))
}

async function upload(tab, paths, dir = tab.path) {
  await act(tab, async () => {
    if (await api.invoke('sftp:upload', tab.connId, paths, dir)) { toast(t('t.uploaded')); refreshFolders([dir]) }
  }, false)
}
// Upload button: on macOS one dialog picks files and folders; elsewhere the dialog does one or the other
async function uploadPicker(ex, e) {
  const pick = async kind => { const paths = await api.invoke('files:pick', kind); if (paths.length && ex.path) upload(ex, paths) }
  if (api.platform === 'darwin') return pick('any')
  const r = e.currentTarget.getBoundingClientRect()
  menu(r.left, r.bottom + 4, [{ label: t('up.files'), icon: 'file', fn: () => pick('file') }, { label: t('up.folder'), icon: 'folder', fn: () => pick('dir') }])
}

const appsMenu = (tab, remote) => async () => [
  { label: t('editor.internal'), icon: 'file-code', fn: () => openInEditor(tab, remote) },
  '-',
  ...(await api.invoke('apps:list')).map(a => ({ label: a.label, fn: () => act(tab, () => api.invoke('sftp:edit', tab.connId, remote, a.target), false) })),
  { label: t('ctx.default_app'), fn: () => act(tab, () => api.invoke('sftp:edit', tab.connId, remote), false) },
  '-',
  { label: t('ctx.other'), fn: async () => { const p = await api.invoke('apps:pick'); if (p) act(tab, () => api.invoke('sftp:edit', tab.connId, remote, p), false) } },
]

async function extractArchive(tab, file, toFolder) {
  if (!toFolder && !confirm(t('dlg.confirm_extract', { name: file.name }))) return
  toast(t('t.extracting', { name: file.name }), false, 600000)
  await act(tab, async () => { await api.invoke('sftp:extract', tab.connId, join(tab.path, file.name), toFolder); toast(t('t.extracted', { name: file.name })) })
  if ($('#toast').textContent.startsWith(t('t.extracting', { name: file.name }))) $('#toast').hidden = true
}

async function compressItems(tab, items, format) {
  const v = await modal(t('ctx.compress'), [{ name: 'name', label: t('dlg.archive_name'), value: archive.archiveName(items.map(x => x.name), format) }], t('btn.create'))
  const out = v?.name.trim()
  if (!out) return
  toast(t('t.compressing', { name: out }), false, 600000)
  await act(tab, async () => { await api.invoke('sftp:compress', tab.connId, tab.path, items.map(x => x.name), format, out); toast(t('t.compressed', { name: out })) })
  if ($('#toast').textContent.startsWith(t('t.compressing', { name: out }))) $('#toast').hidden = true
}

// Copy files straight to another saved server, connection to connection
async function copyToServer(tab, files) {
  const choices = servers.filter(x => !x.loading && !x.vaultId)
  const v = await modal(t('ctx.copy_to_server'), [
    { name: 'server', label: t('copy.server'), type: 'select', value: choices.find(x => x.id !== tab.server.id)?.id || choices[0].id, options: choices.map(x => [x.id, `${x.name} — ${serverTarget(x)}`]) },
    { name: 'dir', label: t('copy.dir'), value: '/' },
  ], t('btn.copy'))
  if (!v) return
  try { await api.invoke('transfer:copyToServer', tab.connId, files, v.server, v.dir.trim() || '/') } catch (e) { toast(errText(e), true) }
}

async function shareLink(tab, file) {
  const v = await modal(t('ctx.share_link'), [{ name: 'ttl', label: t('share.expiry'), type: 'select', value: '86400', options: [['3600', t('share.1h')], ['86400', t('share.1d')], ['604800', t('share.7d')]] }], t('btn.copy'))
  if (!v) return
  try { await navigator.clipboard.writeText(await api.invoke('storage:link', tab.connId, file, +v.ttl)); toast(t('t.link_copied')) } catch (e) { toast(errText(e), true) }
}

// "Downloaded to …" with a button that shows the file in the Finder / Explorer, as browsers do
const revealLabel = () => t(api.platform === 'darwin' ? 'dl.show_mac' : api.platform === 'win32' ? 'dl.show_win' : 'dl.show_other')
const revealFile = p => api.invoke('files:reveal', p).catch(e => toast(errText(e), true))
function downloadedToast(p) { toast(t('t.downloaded', { path: p }), false, 8000, { label: revealLabel(), fn: () => revealFile(p) }) }

// ---------- Copier / couper / coller, glisser-déposer, déplacer ----------
// Cyberdog's own file clipboard: what was copied or cut, on which connection. Paste copies (or moves) it into the
// folder of the active pane, on any server or the local pane; files are copied through the transfer queue.
let fileClipboard = null // { mode: 'copy' | 'move', connId, serverId, dir, names }
const modKey = combo => shortcuts.label(combo, api.platform === 'darwin')
const selection = ex => ex.view.filter(x => ex.sel.has(x.name))
function copyFiles(ex, cut = false) {
  const sel = selection(ex)
  if (!sel.length || !ex.connId || !ex.path) return
  fileClipboard = { mode: cut ? 'move' : 'copy', connId: ex.connId, serverId: ex.server.id, dir: ex.path, names: sel.map(x => x.name) }
  paintCut()
  toast(t(cut ? 't.clip_cut' : 't.clip_copied', { n: sel.length }))
}
// rows waiting to be moved are dimmed
function paintCut() {
  const c = fileClipboard?.mode === 'move' ? fileClipboard : null
  tabs.forEach(tb => tb.panes?.forEach(p => p.rowEls?.forEach(r => r.classList.toggle('cut', !!c && p.connId === c.connId && p.path === c.dir && c.names.includes(r.dataset.name)))))
}
// refresh the panes showing these folders (any server: a needless refresh is harmless)
function refreshFolders(dirs) {
  tabs.forEach(tb => tb.panes?.forEach(p => { if (p.path && dirs.includes(p.path) && !p.explorer.classList.contains('loading')) load(p, p.path, false, true) }))
}
const parentOf = p => p.slice(0, p.lastIndexOf('/')) || '/'
// Copy or move paths of connection `fromConn` into `dir` of the pane `ex`
async function transferFiles(ex, fromConn, paths, dir, mode) {
  try {
    await ensure(ex)
    const r = await api.invoke('files:paste', fromConn, paths, ex.connId, dir, mode)
    if (r?.ok) refreshFolders([dir, ...new Set(paths.map(parentOf))])
    return r?.ok
  } catch (e) { toast(errText(e), true); refreshFolders([dir, ...new Set(paths.map(parentOf))]) }
}
async function pasteFiles(ex, dir = ex.path) {
  const c = fileClipboard
  if (!c || !dir) return
  if (c.mode === 'move') { fileClipboard = null; paintCut() }
  await transferFiles(ex, c.connId, c.names.map(n => join(c.dir, n)), dir, c.mode)
}
function duplicateFiles(ex, sel = selection(ex)) {
  if (sel.length && ex.path) transferFiles(ex, ex.connId, sel.map(x => join(ex.path, x.name)), ex.path, 'copy')
}
async function moveTo(ex, sel = selection(ex)) {
  if (!sel.length) return
  const v = await modal(t('ctx.move_to'), [{ name: 'dir', label: t('move.dir'), value: ex.path }], t('btn.move'))
  let dir = v?.dir.trim().replace(/(.)\/+$/, '$1')
  if (!dir) return
  if (!dir.startsWith('/')) dir = join(ex.path, dir)
  if (dir !== ex.path) transferFiles(ex, ex.connId, sel.map(x => join(ex.path, x.name)), dir, 'move')
}

// Drag and drop. Inside Cyberdog a drag moves files on the same server (copies them with Alt) and copies them
// between servers, connection to connection. Dragging to the Finder / Explorer needs local copies: they are prepared
// when the button is pressed, and the drag starts as a native one once they are ready; otherwise it stays inside
// the window and Cyberdog says to drag again.
let dragSource = null // { ex, connId, paths, files, at }
const DRAG_TYPE = 'application/x-cyberdog'
const acceptsDrop = e => e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes(DRAG_TYPE)
function startRowDrag(ex, e, ev) {
  clearTimeout(ex.dragTimer)
  const names = ex.sel.has(e.name) ? [...ex.sel] : [e.name]
  const prep = prepareDrag(ex, e)
  dragSource = { ex, connId: ex.connId, paths: names.map(n => join(ex.path, n)), files: prep.files, at: Date.now() }
  if (prep.files) { ev.preventDefault(); api.send('drag:start', prep.files); return }
  ev.dataTransfer.setData(DRAG_TYPE, '1')
  ev.dataTransfer.effectAllowed = 'copyMove'
  const source = dragSource
  ev.target.addEventListener('dragend', end => {
    const outside = end.clientX <= 0 || end.clientY <= 0 || end.clientX >= innerWidth || end.clientY >= innerHeight
    if (end.dataTransfer.dropEffect === 'none' && outside) prep.promise?.then(() => { source.files = prep.files; toast(prep.files ? t('t.drag_again') : t('err.drag_too_big', { size: '300 MB' }), !prep.files) })
  }, { once: true })
}
async function dropFiles(ex, e, dir) {
  e.preventDefault()
  e.stopPropagation()
  document.querySelectorAll('.drop, .drop-into').forEach(el => el.classList.remove('drop', 'drop-into'))
  if (!dir) return
  const paths = [...e.dataTransfer.files].map(api.pathOf)
  const src = dragSource
  const internal = src && Date.now() - src.at < 120000 && (e.dataTransfer.types.includes(DRAG_TYPE) || (paths.length > 0 && !!src.files && paths.every(p => src.files.includes(p))))
  if (internal) {
    dragSource = null
    const same = src.ex.server.id === ex.server.id
    const mode = same && !e.altKey ? 'move' : 'copy'
    if (same && mode === 'move' && src.paths.every(p => parentOf(p) === dir || p === dir)) return
    // a drag that ends on the wrong folder must not move server files silently (issue #6)
    if (same && mode === 'move') {
      const one = src.paths.length === 1 && src.paths[0].slice(src.paths[0].lastIndexOf('/') + 1)
      if (!confirm(one ? t('dlg.confirm_move_one', { name: one, dir }) : t('dlg.confirm_move_many', { n: src.paths.length, dir }))) return
    }
    return transferFiles(ex, src.connId, src.paths, dir, mode)
  }
  if (paths.length) upload(ex, paths, dir)
}
// a folder row (or "..") receives files dropped on it
function dropTarget(ex, row, dir) {
  row.ondragover = ev => {
    if (!acceptsDrop(ev) || dragSource?.paths.includes(dir)) return
    ev.preventDefault(); ev.stopPropagation()
    ex.explorer.classList.remove('drop'); row.classList.add('drop-into')
  }
  row.ondragleave = () => row.classList.remove('drop-into')
  row.ondrop = ev => dropFiles(ex, ev, dir)
}

// ---------- Propriétés, lien symbolique, URL, nouvel onglet ----------
async function showInfo(ex, sel = selection(ex)) {
  if (!sel.length) return
  const one = sel.length === 1 ? sel[0] : null
  const paths = sel.map(x => join(ex.path, x.name))
  const size = h('span', { textContent: t('info.computing') }), content = h('span', { textContent: t('info.computing') }), link = h('span', { className: 'mono' })
  const row = (label, value) => h('div', { className: 'info-row' }, h('span', { className: 'dim', textContent: label }), typeof value === 'string' ? h('span', { textContent: value }) : value)
  const rows = [
    row(t('info.where'), h('span', { className: 'mono', textContent: one ? paths[0] : ex.path })),
    ...(one ? [row(t('col.type'), typeOf(one) + (extOf(one) ? ` (.${extOf(one)})` : ''))] : [row(t('info.items'), t('ex.items', { n: sel.length }))]),
    row(t('col.size'), size),
    ...(sel.some(x => x.isDir) ? [row(t('info.content'), content)] : []),
    ...(one?.isLink ? [row(t('info.link'), link)] : []),
    ...(one && one.mtime ? [row(t('col.modified'), new Date(one.mtime).toLocaleString(lang, { dateStyle: 'full', timeStyle: 'medium' }))] : []),
    ...(one && hasPerms(ex.server) ? [row(t('col.owner'), `${one.owner} · ${one.group}`), row(t('col.perms'), `${permsOf(one)} (${(one.mode & 0o7777).toString(8).padStart(4, '0')})`)] : []),
  ]
  const m = $('#modal')
  const close = () => { m.hidden = true; m.replaceChildren(); m.onmousedown = null }
  const card = h('section', { className: 'card info-card', role: 'dialog', ariaModal: 'true', ariaLabel: t('ctx.info'), tabIndex: -1, onkeydown: ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close() } } },
    h('h3', {}, h('span', { className: 'fi ic-' + (one ? fileIcon(one, extOf(one)).kind : 'file'), innerHTML: icon(one ? fileIcon(one, extOf(one)).name : 'copy') }), h('span', { textContent: one ? one.name : t('ex.selected', { n: sel.length }) })),
    h('div', { className: 'info-list' }, ...rows),
    h('div', { className: 'btns' },
      ...(one && hasPerms(ex.server) ? [h('button', { type: 'button', textContent: t('ctx.permissions'), onclick: () => { close(); permissionDialog(ex, one, paths[0]) } })] : []),
      h('button', { type: 'button', className: 'primary', textContent: 'OK', onclick: close })))
  m.onmousedown = ev => { if (ev.target === m) close() }
  m.replaceChildren(card); m.hidden = false
  card.querySelector('button.primary').focus()
  try {
    await ensure(ex)
    const r = await api.invoke('files:info', ex.connId, paths)
    size.textContent = (r.partial ? '≥ ' : '') + sizeOf(r.size) + (r.size >= 1024 ? ` (${r.size.toLocaleString(lang)} ${t('info.bytes')})` : '')
    content.textContent = (r.partial ? '≥ ' : '') + t('info.counts', { files: r.files.toLocaleString(lang), dirs: r.dirs.toLocaleString(lang) })
    if (one?.isLink) link.textContent = r.links[paths[0]] || '—'
  } catch (e) { size.textContent = errText(e); content.textContent = '—' }
}
async function newSymlink(ex, target = '') {
  const name = target ? target.slice(target.lastIndexOf('/') + 1) + ' (link)' : ''
  const v = await modal(t('ctx.symlink'), [{ name: 'name', label: t('link.name'), value: name }, { name: 'target', label: t('link.target'), value: target }], t('btn.create'))
  const n = v?.name.trim(), to = v?.target.trim()
  if (n && to) act(ex, () => api.invoke('files:symlink', ex.connId, to, n.startsWith('/') ? n : join(ex.path, n)))
}
function copyUrl(ex, sel) {
  const urls = sel.map(x => fileTools.fileUrl(ex.server, join(ex.path, x.name))).filter(Boolean)
  if (urls.length) { navigator.clipboard.writeText(urls.join('\n')); toast(t('t.url_copied')) }
}
const canUrl = server => !!fileTools.fileUrl(server, '/')
const canSymlink = server => isShell(server)

function ctxMenu(tab, e) {
  e.preventDefault()
  const paste = fileClipboard && tab.path ? [{ label: t('ctx.paste'), icon: 'clipboard', hint: modKey('Mod+V'), fn: () => pasteFiles(tab) }] : []
  const newTab = !tab.localPane ? [{ label: t('ctx.new_tab'), icon: 'plus', fn: () => openFiles(tab.server, { path: tab.path }) }] : []
  const base = [
    { label: t('tb.new_folder'), icon: 'folder-plus', fn: () => newItem(tab, 'dir') },
    { label: t('tb.new_file'), icon: 'file-plus', fn: () => newItem(tab, 'file') },
    ...(canSymlink(tab.server) ? [{ label: t('ctx.symlink'), icon: 'link', fn: () => newSymlink(tab) }] : []),
    ...paste,
    { label: t('tb.upload'), icon: 'upload', fn: () => uploadPicker(tab, { currentTarget: { getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }) } }) },
    ...newTab,
    ...(typeof syncMenuItems === 'function' ? syncMenuItems(tab, tab.path) : []),
    { label: t('tb.refresh'), icon: 'refresh', fn: () => load(tab, tab.path, false, true) },
  ]
  const row = e.target.closest('[data-name]')
  if (!row) { tab.sel.clear(); paintSel(tab); return menu(e.clientX, e.clientY, base) }
  if (!tab.sel.has(row.dataset.name)) { tab.sel = new Set([row.dataset.name]); paintSel(tab) }
  const sel = selection(tab)
  const one = sel.length === 1 ? sel[0] : null
  const full = x => join(tab.path, x.name)
  const remote = tab.server.type !== 'local'
  menu(e.clientX, e.clientY, [
    ...(remote ? [{ label: t('ctx.download'), icon: 'download', fn: () => act(tab, async () => { const r = await api.invoke('sftp:download', tab.connId, sel.map(full)); if (r) downloadedToast(r) }, false) },
      { label: t('ctx.queue'), icon: 'download', fn: () => act(tab, async () => { const r = await api.invoke('sftp:download', tab.connId, sel.map(full), { hold: true }); if (r) downloadedToast(r) }, false) }] : []),
    ...(remote && servers.some(x => !x.loading && !x.vaultId) ? [{ label: t('ctx.copy_to_server'), icon: 'upload', fn: () => copyToServer(tab, sel.map(full)) }] : []),
    '-',
    { label: t('ctx.copy'), icon: 'copy', hint: modKey('Mod+C'), fn: () => copyFiles(tab) },
    { label: t('ctx.cut'), icon: 'scissors', hint: modKey('Mod+X'), fn: () => copyFiles(tab, true) },
    ...(fileClipboard ? (one?.isDir ? [{ label: t('ctx.paste_into', { name: one.name }), icon: 'clipboard', fn: () => pasteFiles(tab, full(one)) }] : paste) : []),
    { label: t('ctx.duplicate'), icon: 'copy', hint: modKey('Mod+D'), fn: () => duplicateFiles(tab, sel) },
    { label: t('ctx.move_to'), icon: 'folder', fn: () => moveTo(tab, sel) },
    ...(one ? [{ label: t('ctx.rename'), icon: 'pencil', hint: 'F2', fn: () => renameItem(tab, one) }] : []),
    { label: t('ctx.copy_text'), icon: 'copy', children: () => [
      { label: t('ctx.copy_name'), fn: () => navigator.clipboard.writeText(sel.map(x => x.name).join('\n')) },
      { label: t('ctx.copy_path'), hint: modKey('Mod+Shift+C'), fn: () => navigator.clipboard.writeText(sel.map(full).join('\n')) },
      ...(canUrl(tab.server) ? [{ label: t('ctx.copy_url'), fn: () => copyUrl(tab, sel) }] : []),
    ] },
    '-',
    ...(one && !one.isDir ? [{ label: t('ctx.edit_with'), icon: 'edit', children: appsMenu(tab, full(one)) }] : []),
    ...(one && !one.isDir && isShell(tab.server) && archive.kind(one.name)
      ? [{ label: t('ctx.extract_here'), icon: 'archive', fn: () => extractArchive(tab, one, false) },
         ...(archive.kind(one.name).single ? [] : [{ label: t('ctx.extract_to', { name: archive.folderName(one.name) }), icon: 'folder-plus', fn: () => extractArchive(tab, one, true) }])]
      : []),
    ...(isShell(tab.server) ? [{ label: t('ctx.compress'), icon: 'archive', children: () => archive.formats.map(f => ({ label: '.' + f, fn: () => compressItems(tab, sel, f) })) }] : []),
    ...(one && hasPerms(tab.server) ? [{ label: t('ctx.permissions'), icon: 'lock', fn: () => permissionDialog(tab, one, full(one)) }] : []),
    ...(one && !one.isDir && canLink(tab.server) ? [{ label: t('ctx.share_link'), icon: 'link', fn: () => shareLink(tab, full(one)) }] : []),
    ...(one && canSymlink(tab.server) ? [{ label: t('ctx.symlink_to'), icon: 'link', fn: () => newSymlink(tab, full(one)) }] : []),
    ...(one?.isDir && !tab.localPane ? [{ label: t('ctx.open_tab'), icon: 'plus', fn: () => openFiles(tab.server, { path: full(one) }) }] : []),
    ...(one?.isDir && typeof syncMenuItems === 'function' ? syncMenuItems(tab, full(one), { panes: false }) : []),
    { label: t('ctx.info'), icon: 'info', hint: modKey('Mod+I'), fn: () => showInfo(tab, sel) },
    '-',
    { label: t('ctx.delete'), icon: 'trash', danger: true, fn: () => confirm(one ? t('dlg.confirm_del_one', { name: one.name }) : t('dlg.confirm_del_many', { n: sel.length })) && act(tab, () => api.invoke('sftp:rm', tab.connId, sel.map(full))) },
    '-',
    ...base,
  ])
}

// ---------- Filtre (masquer des fichiers par motif) ----------
// One filter for every explorer, remembered on this computer. The funnel button lights up while it hides something.
let fileFilter = (() => { try { return { enabled: false, patterns: '', dotfiles: false, ...JSON.parse(localStorage.getItem('cyberdog.filter') || '{}') } } catch { return { enabled: false, patterns: '', dotfiles: false } } })()
function setFilter(patch) {
  fileFilter = { ...fileFilter, ...patch }
  try { localStorage.setItem('cyberdog.filter', JSON.stringify(fileFilter)) } catch {}
  tabs.forEach(tb => tb.panes?.forEach(p => { if (p.path) draw(p); paintFilterBox(p) }))
}
function paintFilterBox(ex) {
  ex.filterBtn.classList.toggle('on', fileTools.active(fileFilter))
  if (ex.filterBox.hidden) return
  ex.filterEnabled.checked = fileFilter.enabled
  ex.filterDot.checked = fileFilter.dotfiles
  if (document.activeElement !== ex.filterInput) ex.filterInput.value = fileFilter.patterns
  const hidden = ex.entries.length - (ex.view?.length ?? ex.entries.length)
  ex.filterCount.textContent = fileTools.active(fileFilter) ? t('filter.count', { n: hidden }) : t('filter.off')
}
function buildFilter(ex) {
  ex.filterEnabled = h('input', { type: 'checkbox', onchange: () => setFilter({ enabled: ex.filterEnabled.checked }) })
  ex.filterDot = h('input', { type: 'checkbox', onchange: () => setFilter({ dotfiles: ex.filterDot.checked, enabled: true }) })
  ex.filterInput = h('input', { spellcheck: false, placeholder: '*.log, node_modules, .DS_Store', oninput: () => setFilter({ patterns: ex.filterInput.value, enabled: true }),
    onkeydown: e => { if (e.key === 'Escape' || e.key === 'Enter') { ex.filterBox.hidden = true; ex.table?.focus() } } })
  ex.filterCount = h('small', { className: 'dim' })
  const label = h('span'); label.dataset.i18n = 'filter.enabled'
  const dot = h('span'); dot.dataset.i18n = 'filter.dotfiles'
  const note = h('small', { className: 'dim' }); note.dataset.i18n = 'filter.help'
  ex.filterBox = h('div', { className: 'filterbox', hidden: true },
    h('label', { className: 'check' }, ex.filterEnabled, label),
    ex.filterInput, note,
    h('label', { className: 'check' }, ex.filterDot, dot),
    ex.filterCount)
  ex.filterBtn = ib('filter', 'filter.title', () => {
    ex.filterBox.hidden = !ex.filterBox.hidden
    if (!ex.filterBox.hidden) { paintFilterBox(ex); ex.filterInput.focus() }
  }, 'js-filter-btn filter-btn')
}

// ---------- Recherche ----------
function paintSearch(tab) {
  const { search: S, searchList: list } = tab
  list.replaceChildren()
  const note = key => list.append(h('div', { className: 'msg small', textContent: t(key) }))
  if (S.state === 'hint') return note('search.hint')
  if (S.state === 'loading') return note('search.searching')
  if (S.state === 'error') return list.append(h('div', { className: 'msg small err', textContent: S.error }))
  if (!S.results.length) return note('search.none')
  S.results.forEach((r, i) => {
    const slash = r.path.lastIndexOf('/')
    const fi = fileIcon({ isDir: r.isDir, isLink: false }, extOf({ name: r.path, isDir: r.isDir }))
    list.append(h('div', { className: 'sr' + (i === S.active ? ' active' : ''), onclick: () => reveal(tab, r) },
      h('span', { className: 'fi ic-' + fi.kind, innerHTML: icon(fi.name) }),
      h('span', { className: 'sn', textContent: r.path.slice(slash + 1) }),
      h('span', { className: 'sp', textContent: slash > 0 ? r.path.slice(0, slash) : '/' })))
  })
  list.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
}

async function runSearch(tab) {
  const S = tab.search
  const q = tab.searchInput.value.trim()
  const seq = ++S.seq
  if (!q) { S.state = 'hint'; return paintSearch(tab) }
  S.state = 'loading'
  paintSearch(tab)
  try {
    await ensure(tab)
    const r = await api.invoke('search:find', tab.connId, tab.path, q, S.scope)
    if (seq !== S.seq) return
    Object.assign(S, { results: r, state: 'done', active: 0 })
  } catch (e) {
    if (seq !== S.seq) return
    Object.assign(S, { results: [], state: 'error', error: errText(e) })
  }
  paintSearch(tab)
}

function toggleSearch(tab, open = tab.searchBox.hidden) {
  tab.searchBox.hidden = !open
  if (open) { tab.searchInput.focus(); tab.searchInput.select(); runSearch(tab) }
}

// va dans le dossier parent du résultat et le sélectionne
function reveal(tab, r) {
  const i = r.path.lastIndexOf('/')
  tab.pendingSelect = r.path.slice(i + 1)
  toggleSearch(tab, false)
  load(tab, i <= 0 ? '/' : r.path.slice(0, i))
}

function buildSearch(tab) {
  const S = (tab.search = { scope: 'here', seq: 0, state: 'hint', results: [], active: 0 })
  tab.searchInput = h('input', {
    spellcheck: false,
    oninput: () => { clearTimeout(S.timer); S.timer = setTimeout(() => runSearch(tab), 250) },
    onkeydown: e => {
      if (e.key === 'Escape') toggleSearch(tab, false)
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (S.results.length) { S.active = (S.active + (e.key === 'ArrowDown' ? 1 : -1) + S.results.length) % S.results.length; paintSearch(tab) }
      } else if (e.key === 'Enter' && S.results[S.active]) reveal(tab, S.results[S.active])
    },
  })
  tab.searchInput.dataset.i18nPh = 'search.placeholder'
  const chip = (scope, key) => {
    const b = h('button', { className: 'chip', onclick: () => { S.scope = scope; chips.forEach(c => c.classList.toggle('on', c.dataset.scope === scope)); tab.searchInput.focus(); runSearch(tab) } })
    b.dataset.scope = scope
    b.dataset.i18n = key
    return b
  }
  const chips = [chip('here', 'search.here'), chip('all', 'search.all')]
  chips[0].classList.add('on')
  tab.searchList = h('div', { className: 'sresults' })
  tab.searchBox = h('div', { className: 'searchbox', hidden: true },
    h('div', { className: 'srow', innerHTML: icon('search') }, tab.searchInput),
    h('div', { className: 'chips' }, ...chips),
    tab.searchList)
}

// ---------- Explorateur (un « volet » ; l'onglet peut en avoir deux côte à côte) ----------
// Un volet hérite de l'onglet (connexion, serveur) mais possède son propre état : chemin, historique, sélection, tri, recherche.
const ib = (name, titleKey, onclick, cls = '') => { const b = h('button', { className: ('ib ' + cls).trim(), innerHTML: icon(name), onclick }); b.dataset.i18nTitle = titleKey; return b }

function makeExplorer(tab) {
  const ex = Object.create(tab)
  Object.assign(ex, { root: tab, path: '', hist: [], entries: [], view: [], sel: new Set(), sort: { key: 'name', dir: 1 } })
  ex.back = ib('arrow-left', 'ex.back', () => load(ex, ex.hist.pop(), false, true))
  ex.pathInput = h('input', { className: 'path', spellcheck: false,
    onkeydown: e => {
      const done = () => { ex.pathBox.classList.remove('editing'); e.target.blur(); ex.table?.focus({ preventScroll: true }) }
      if (e.key === 'Enter') { load(ex, e.target.value.trim()); done() }
      else if (e.key === 'Escape') { e.target.value = ex.path || ''; done() }
    },
    onblur: () => ex.pathBox.classList.remove('editing') })
  ex.crumbs = h('div', { className: 'crumbs', onclick: e => { if (!e.target.closest('.crumb')) editPath(ex) } })
  ex.crumbs.dataset.i18nTitle = 'crumbs.hint'
  ex.crumbs.dataset.testid = 'path-crumbs'
  ex.pathInput.dataset.testid = 'path-input'
  new ResizeObserver(() => fitCrumbs(ex)).observe(ex.crumbs)
  ex.head = h('div', { className: 'row head' })
  ex.body = h('div')
  ex.statusL = h('span')
  ex.statusR = h('span')
  ex.transfer = buildTransfers(ex)
  ex.splitBtn = ib('split', 'ex.split', () => toggleSplit(ex))
  ex.localBtn = ib('monitor', 'ex.local', () => toggleLocal(ex), 'js-local-btn')
  ex.localBtn.hidden = !settings.showLocalPane // off by default; Settings -> General
  // the local pane next to the server: compare the two folders (sync-panel.js)
  ex.compareBtn = ib('sync', 'sync.compare_panes', () => comparePanes(ex), 'js-compare-btn')
  ex.compareBtn.hidden = true
  ex.pathsBtn = ib('bookmark', 'paths.title', () => { ex.pathsBox.hidden = !ex.pathsBox.hidden; if (!ex.pathsBox.hidden) paintPathsBox(ex) }, 'pbtn js-paths-btn')
  ex.pathsBox = h('div', { className: 'pathsbox', hidden: true })
  buildSearch(ex)
  buildFilter(ex)
  const table = ex.table = h('div', { className: 'table', oncontextmenu: e => ctxMenu(ex, e), onclick: e => { if (!e.target.closest('.row')) { ex.sel.clear(); paintSel(ex) } } }, ex.head, ex.body)
  ex.explorer = h('div', { className: 'explorer' + (hasPerms(tab.server) ? '' : ' nofs') },
    h('div', { className: 'toolbar' },
      ex.back, (ex.pathBox = h('div', { className: 'pathbox' }, ex.crumbs, ex.pathInput, ex.pathsBtn)),
      ex.filterBtn,
      ...(isShell(tab.server) ? [ib('search', 'ex.search', () => toggleSearch(ex), 'js-search-btn')] : []),
      ex.splitBtn, ex.localBtn, ex.compareBtn,
      ib('upload', 'tb.upload', e => uploadPicker(ex, e)),
      ib('folder-plus', 'tb.new_folder', () => newItem(ex, 'dir')),
      ib('file-plus', 'tb.new_file', () => newItem(ex, 'file')),
      ib('refresh', 'tb.refresh', () => load(ex, ex.path || null, false, true))),
    ex.searchBox,
    ex.filterBox,
    ex.pathsBox,
    table,
    h('div', { className: 'status' }, ex.statusL, ex.transfer, ex.statusR))
  ex.explorer.dataset.testid = 'explorer'
  ex.explorer.addEventListener('mousedown', () => { tab.active = ex; tab.panes.forEach(p => p.explorer.classList.toggle('active', p === ex && tab.panes.length > 1)) })
  ex.explorer.ondragover = e => {
    if (!acceptsDrop(e)) return
    e.preventDefault()
    ex.explorer.querySelectorAll('.drop-into').forEach(r => r.classList.remove('drop-into'))
    // dropping files back where they come from does nothing: no highlight
    if (dragSource?.ex === ex && Date.now() - dragSource.at < 120000) return
    ex.explorer.classList.add('drop')
  }
  ex.explorer.ondragleave = e => { if (!ex.explorer.contains(e.relatedTarget)) ex.explorer.classList.remove('drop') }
  ex.explorer.ondrop = e => dropFiles(ex, e, ex.path)
  applyI18n(ex.explorer)
  return ex
}

// ---------- Chemin : fil d'Ariane cliquable, qui devient un champ pour taper un chemin ----------
// Each folder of the path is a button (click: go there, drop files on it, right-click: copy, new tab, paste).
// A click on an empty area, or Cmd/Ctrl+L, turns it into the text field; Enter goes there, Escape or leaving it
// comes back. When the path is too long, the first folders fold into "…" (a menu lists them).
function paintCrumbs(ex) {
  ex.crumbsFor = ex.path
  const parts = (ex.path || '').split('/').filter(Boolean)
  const paths = ['/', ...parts.map((_, i) => '/' + parts.slice(0, i + 1).join('/'))]
  const crumb = i => {
    const last = i === paths.length - 1
    const b = h('button', { type: 'button', className: 'crumb' + (last ? ' current' : ''), textContent: i ? parts[i - 1] : '/', title: paths[i],
      onclick: e => { e.stopPropagation(); if (last) editPath(ex); else load(ex, paths[i], true, true) },
      oncontextmenu: e => crumbMenu(ex, e, paths[i]) })
    dropTarget(ex, b, paths[i])
    return b
  }
  ex.crumbPaths = paths
  ex.crumbMore = h('button', { type: 'button', className: 'crumb more', textContent: '…', hidden: true,
    onclick: e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, ex.crumbHidden.map(i => ({ label: paths[i], icon: 'folder', fn: () => load(ex, paths[i], true, true) }))) } })
  ex.crumbMore.dataset.i18nTitle = 'crumbs.more'
  ex.crumbMore.title = t('crumbs.more')
  ex.crumbGroups = parts.map((_, i) => h('span', { className: 'crumb-group' }, h('span', { className: 'crumb-sep', textContent: '›' }), crumb(i + 1)))
  ex.crumbs.replaceChildren(...(ex.path ? [crumb(0), ex.crumbMore, ...ex.crumbGroups] : []))
  if (typeof paintSyncBadge === 'function') paintSyncBadge(ex) // a synchronized folder (sync-panel.js)
  fitCrumbs(ex)
}
function fitCrumbs(ex) {
  const groups = ex.crumbGroups || []
  if (!ex.crumbs.isConnected || !ex.crumbMore) return
  groups.forEach(g => (g.hidden = false))
  ex.crumbs.classList.remove('tight')
  ex.crumbMore.hidden = true
  ex.crumbHidden = []
  for (let i = 0; i < groups.length - 1 && ex.crumbs.scrollWidth > ex.crumbs.clientWidth; i++) {
    groups[i].hidden = true
    ex.crumbHidden.push(i + 1)
    ex.crumbMore.hidden = false
  }
  ex.crumbs.classList.toggle('tight', ex.crumbs.scrollWidth > ex.crumbs.clientWidth)
}
function editPath(ex) {
  ex.pathBox.classList.add('editing')
  ex.pathInput.value = ex.path || ''
  ex.pathInput.focus()
  ex.pathInput.select()
}
function crumbMenu(ex, e, dir) {
  e.preventDefault(); e.stopPropagation()
  const name = dir === '/' ? '/' : dir.slice(dir.lastIndexOf('/') + 1)
  menu(e.clientX, e.clientY, [
    { label: t('ctx.copy_path'), icon: 'copy', fn: () => navigator.clipboard.writeText(dir) },
    ...(canUrl(ex.server) ? [{ label: t('ctx.copy_url'), icon: 'link', fn: () => { navigator.clipboard.writeText(fileTools.fileUrl(ex.server, dir)); toast(t('t.url_copied')) } }] : []),
    ...(fileClipboard ? [{ label: t('ctx.paste_into', { name }), icon: 'clipboard', fn: () => pasteFiles(ex, dir) }] : []),
    ...(!ex.localPane ? [{ label: t('ctx.open_tab'), icon: 'plus', fn: () => openFiles(ex.server, { path: dir }) }] : []),
    '-',
    { label: t('kb.path'), icon: 'pencil', hint: modKey('Mod+L'), fn: () => editPath(ex) },
  ])
}

// Fenêtre scindée en deux explorateurs indépendants (comparer, copier d'un dossier à l'autre par glisser-déposer)
function layoutExplorers(tab) {
  const [a, b] = tab.panes
  const split = !!b
  const divider = h('div', { className: 'pane-rz' })
  if (split) {
    dragResize(divider, { axis: 'x', min: 240, max: () => tab.explorers.offsetWidth - 240, get: () => a.explorer.offsetWidth, set: w => (a.explorer.style.flex = `0 0 ${w}px`) })
  }
  a.explorer.style.flex = ''
  tab.explorers.replaceChildren(...(split ? [a.explorer, divider, b.explorer] : [a.explorer]))
  const local = tab.panes.some(p => p.localPane) && tab.panes.some(p => !p.localPane)
  tab.panes.forEach(p => { p.splitBtn.classList.toggle('on', split); p.compareBtn.hidden = !local; p.explorer.classList.toggle('active', split && p === tab.active) })
}

function closePane(tab, pane) {
  if (pane.localPane && pane.connId) api.invoke('conn:close', pane.connId)
  tab.panes.splice(tab.panes.indexOf(pane), 1)
  tab.active = tab.panes[0]
  layoutExplorers(tab)
  rememberConnections()
}
function toggleSplit(ex) {
  const tab = ex.root
  if (tab.panes.length === 1) {
    const p = makeExplorer(tab)
    p.sort = { ...ex.sort }
    tab.panes.push(p)
    tab.active = p
    layoutExplorers(tab)
    load(p, ex.path || null)
  } else closePane(tab, ex)
}
// The local pane: this computer's files next to the server, as a second pane with its own connection
function toggleLocal(ex) {
  const tab = ex.root
  const existing = tab.panes.find(p => p.localPane)
  if (existing) return closePane(tab, existing)
  if (tab.panes.length > 1) closePane(tab, tab.panes[1])
  const p = makeExplorer(tab)
  Object.assign(p, { localPane: true, server: LOCAL_PANE_SERVER, connId: null, home: null, sort: { ...ex.sort } })
  p.pathsBtn.hidden = true
  p.explorer.classList.toggle('nofs', !hasPerms(p.server))
  tab.panes.push(p)
  tab.active = p
  layoutExplorers(tab)
  load(p, null)
}

// ---------- Onglet serveur : explorateur(s) + terminal (bas) + panneau (droite) + barre d'outils ----------
// The last folder seen on each server, on this computer: a server opened again comes back there
const LAST_FOLDERS = 'cyberdog.lastFolders'
function lastFolder(server) { try { return JSON.parse(localStorage.getItem(LAST_FOLDERS) || '{}')[server.id] || null } catch { return null } }
function rememberFolder(server, path) {
  if (!server?.id || !path) return
  try {
    const all = JSON.parse(localStorage.getItem(LAST_FOLDERS) || '{}')
    delete all[server.id]
    all[server.id] = path
    const ids = Object.keys(all)
    for (const id of ids.slice(0, Math.max(0, ids.length - 300))) delete all[id] // the 300 most recent servers
    localStorage.setItem(LAST_FOLDERS, JSON.stringify(all))
  } catch {}
}

// path: the folder to open (otherwise the last one seen on this server, or home); split: a second explorer at that folder
// -> the new tab
function openFiles(server, { terminal = false, path = null, split = null } = {}) {
  path ||= lastFolder(server)
  if(server.loading)return
  const tab = { id: uid(), kind: 'files', opening: true, server, connId: null, panes: [], terms: [], panel: null, term: null, termId: null, results: [], certificates: newCertificates(), keys: newKeys(), dash: newDash(), processes: newProcesses(), schedules: newSchedules(), svc: newSvc(), docker: newDocker(), kube: newKube(), dbs: newDbs(), logs: newLogs() }
  tab.panes.push((tab.active = makeExplorer(tab)))
  tab.explorers = h('div', { className: 'explorers' })
  layoutExplorers(tab)

  // terminal (bas)
  buildTermDock(tab, true)
  const openingTitle = h('b', { textContent: t('srv.opening') })
  openingTitle.dataset.i18n = 'srv.opening'
  tab.openLoader = h('div', { className: 'connection-loader', role: 'status', ariaLive: 'polite' },
    h('img', { className: 'connection-dog', src: 'assets/icon.svg', alt: '' }), openingTitle,
    h('small', { textContent: `${server.name} · ${serverTarget(server)}` }))
  tab.wsMain = h('div', { className: 'ws-main opening', ariaBusy: 'true' }, tab.explorers, tab.termWrap, tab.openLoader)

  // panneau de droite (largeur commune à tous les panneaux, redimensionnable)
  tab.rpanelTitle = h('span', { className: 'rp-title' })
  tab.rpanelActions = h('span', { className: 'rp-actions' })
  tab.rpanelBody = h('div', { className: 'rp-body' })
  const rz = h('div', { className: 'rz rz-left' })
  const panelWidth = () => (tab.panel === 'editor' || tab.panel === 'databases' ? 'epw' : 'rpw')
  dragResize(rz, { axis: 'x', dir: -1, min: 290, max: () => Math.max(290, innerWidth - (tab.panel === 'editor' || tab.panel === 'databases' ? 420 : 560)), get: () => tab.rpanel.offsetWidth, set: w => root.style.setProperty('--' + panelWidth(), w + 'px'), done: () => saveSize(panelWidth(), tab.rpanel.offsetWidth) })
  tab.rpanel = h('div', { className: 'rpanel', hidden: true }, rz,
    h('div', { className: 'rp-head' }, tab.rpanelTitle, tab.rpanelActions, ib('x', 'panel.close', () => setPanel(tab, tab.panel))),
    tab.rpanelBody)

  // barre d'outils (tout à droite)
  tab.bar = {}
  tab.barToggle = h('button', { className: 'ib rbar-toggle', onclick: toggleRightBar })
  tab.rightBar = h('nav', { className: 'rbar', ariaLabel: t('bar.views') })
  tab.rightBar.ondragover = e => { if (barDrag?.tab === tab) e.preventDefault() }
  tab.rightBar.ondrop = e => { if (barDrag?.tab !== tab) return; e.preventDefault(); barDrag.dropped = true }
  rebuildBar(tab)
  tab.el = h('div', { className: 'pane ws' }, tab.wsMain, tab.rpanel, tab.rightBar)
  applyI18n(tab.el)
  updateBar(tab)

  addTab(tab)
  tab.active.wantedPath = path
  // a folder that is gone (or not allowed any more) falls back to the home folder
  const open = (pane, p) => load(pane, p).then(() => { if (p && pane.error && (pane.root || pane).connId) return load(pane, null) })
  if (split) {
    const second = makeExplorer(tab)
    second.wantedPath = split
    tab.panes.push(second)
    layoutExplorers(tab)
    open(second, split)
  }
  if (isShell(server) && typeof autoStartTunnels === 'function') autoStartTunnels(server)
  open(tab.active, path).finally(() => {
    tab.opening = false
    tab.wsMain.classList.remove('opening')
    tab.wsMain.ariaBusy = 'false'
    tab.openLoader.remove()
    // the action chosen to run when this server opens (Settings › Servers, or the server's Other options)
    const startAction = launchAction(server, 'startAction')
    if (startAction && !tab.closed && tab.connId) runAction(tab, startAction, false, { auto: true })
  })
  if ((terminal || autoTerminal(server)) && isShell(server)) openTerminal(tab)
  return tab
}

// ---------- Init ----------
;(async () => {
  if (document.readyState === 'loading') await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
  document.body.classList.add(api.platform === 'darwin' ? 'mac' : 'other')
  $('#app-version').textContent = 'v' + await api.invoke('app:version')
  root.style.setProperty('--sbw', loadSize('sbw', 290) + 'px')
  root.style.setProperty('--rpw', Math.max(290, loadSize('rpw', 480)) + 'px')
  root.style.setProperty('--epw', Math.max(420, loadSize('epw', Math.max(600, Math.round(innerWidth * 0.42)))) + 'px')
  dragResize($('#sb-rz'), { axis: 'x', min: 200, max: 480, get: () => $('#sidebar').offsetWidth, set: w => root.style.setProperty('--sbw', w + 'px'), done: () => saveSize('sbw', $('#sidebar').offsetWidth) })
  const s = await api.invoke('settings:get')
  settings = s
  lang = s.lang
  theme = s.theme in THEMES ? s.theme : 'dracula'
  applyIcons(document)
  applyTheme()
  refreshLanguage()
  servers = await api.invoke('servers:list')
  renderServers()
  quickActions = await api.invoke('actions:list')
  logFavs = await api.invoke('favs:list')
  groups = await api.invoke('groups:list')
  savedPaths = await api.invoke('paths:list')
  renderServers()
  if (typeof buildAccountSettings === 'function') await api.invoke('teams:status').then(updateAccount).catch(()=>{})
  servers=await api.invoke('servers:list')
  renderServers()
  if (settings.restoreConnections) {
    const session = await api.invoke('session:get')
    restoringConnections = true
    try { for (const item of session) { const server = servers.find(s => s.id === item.serverId); if (server) openFiles(server, { terminal: item.terminal, path: item.paths?.[0], split: item.paths?.[1] }) } }
    finally { restoringConnections = false; rememberConnections() }
  }
  // first launch of a newer version: the "What's new" tab (whats-new-ui.js)
  if (typeof checkWhatsNew === 'function') checkWhatsNew()
})()
