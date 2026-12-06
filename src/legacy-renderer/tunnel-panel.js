// "Tunnels" panel: SSH port forwarding of the server (local -L, remote -R, dynamic SOCKS5 -D).
// The tunnels run in the main process (tunnels.js) and outlive the tab: they stop when switched off or on quit.
// Reuses h, t, icon, hib, modal, toast, errText, servers, tabs, unlockServerKey, askPassword, AUTH_FAIL.
let tunnelDefs = []
const tunnelStates = new Map()

const tunnelState = id => tunnelStates.get(id) || { state: 'stopped' }
const tunnelOn = id => ['starting', 'active'].includes(tunnelState(id).state)
const tunnelsOf = serverId => tunnelDefs.filter(d => d.serverId === serverId)
const activeTunnels = serverId => tunnelsOf(serverId).filter(d => tunnelState(d.id).state === 'active').length
const tunnelLocal = h => ['127.0.0.1', 'localhost', '::1'].includes(h)
const hostPort = (host, port) => (host.includes(':') ? `[${host}]` : host) + ':' + port
function tunnelRoute(d, st = tunnelState(d.id)) {
  const bind = hostPort(d.bindHost, st.boundPort || d.bindPort)
  if (d.type === 'dynamic') return `SOCKS5 · ${bind}`
  return d.type === 'local' ? `${bind} → ${hostPort(d.destHost, d.destPort)}` : `${bind} ⇠ ${hostPort(d.destHost, d.destPort)}`
}

function applyTunnelList(r) {
  tunnelDefs = r.defs || []
  tunnelStates.clear()
  for (const s of r.states || []) tunnelStates.set(s.id, s)
  refreshTunnelViews()
}
function refreshTunnelViews() {
  for (const tb of tabs) if (tb.panel === 'tunnels') paintTunnels(tb)
  if (typeof renderServers === 'function') renderServers()
}
api.on('tunnels:state', s => {
  if (s.state === 'stopped') tunnelStates.delete(s.id)
  else tunnelStates.set(s.id, s)
  refreshTunnelViews()
})
api.invoke('tunnels:list').then(applyTunnelList).catch(() => {})

// Passphrase or password asked like for the terminal, then the start is retried.
async function startTunnel(def) {
  const server = servers.find(s => s.id === def.serverId)
  for (;;) {
    try { await api.invoke('tunnels:start', def.id); return true } catch (e) {
      if (e.message === 'tunnel.cancelled') return false
      if (server && await unlockServerKey(server, e)) continue
      if (server && AUTH_FAIL.test(e.message) && (await askPassword(server))) continue
      toast(`${def.name || tunnelRoute(def)} — ${errText(e)}`, true, 6000)
      return false
    }
  }
}
const stopTunnel = def => api.invoke('tunnels:stop', def.id).catch(e => toast(errText(e), true))

// Tunnels marked "start automatically" go up when the server is opened.
function autoStartTunnels(server) {
  for (const d of tunnelsOf(server.id)) if (d.auto && !tunnelOn(d.id)) startTunnel(d)
}

async function tunnelForm(tab, def, preset = 'local') {
  const d = def || { type: preset, bindHost: '127.0.0.1', bindPort: '', destHost: '127.0.0.1', destPort: '', auto: false }
  const v = await modal(t(def ? 'tun.edit' : 'tun.add'), [
    { name: 'type', label: t('tun.type'), type: 'select', value: d.type, options: [['local', t('tun.type_local')], ['remote', t('tun.type_remote')], ['dynamic', t('tun.type_dynamic')]] },
    { name: 'name', label: t('tun.name'), value: d.name, placeholder: t('tun.name_ph') },
    { name: 'bindHost', label: t('tun.bind_host_local'), value: d.type === 'remote' ? '127.0.0.1' : d.bindHost, placeholder: '127.0.0.1', types: ['local', 'dynamic'] },
    { name: 'bindPort', label: t('tun.bind_port_local'), value: d.type === 'remote' ? '' : d.bindPort, placeholder: '5433', types: ['local', 'dynamic'] },
    { name: 'destHost', label: t('tun.dest_host_server'), value: d.type === 'local' ? d.destHost : '127.0.0.1', placeholder: '127.0.0.1', types: ['local'] },
    { name: 'destPort', label: t('tun.dest_port_server'), value: d.type === 'local' ? d.destPort : '', placeholder: '5432', types: ['local'] },
    { name: 'rBindHost', label: t('tun.bind_host_server'), value: d.type === 'remote' ? d.bindHost : 'localhost', placeholder: 'localhost', types: ['remote'] },
    { name: 'rBindPort', label: t('tun.bind_port_server'), value: d.type === 'remote' ? d.bindPort : '', placeholder: '8080', types: ['remote'] },
    { name: 'rDestHost', label: t('tun.dest_host_local'), value: d.type === 'remote' ? d.destHost : '127.0.0.1', placeholder: '127.0.0.1', types: ['remote'] },
    { name: 'rDestPort', label: t('tun.dest_port_local'), value: d.type === 'remote' ? d.destPort : '', placeholder: '3000', types: ['remote'] },
    { name: 'auto', label: t('tun.auto'), type: 'checkbox', value: d.auto },
  ], def ? t('btn.save') : t('tun.add_ok'), { cls: 'tunnel-form' })
  if (!v) return
  const remote = v.type === 'remote'
  const out = {
    id: def?.id, serverId: tab.server.id, type: v.type, name: v.name, auto: v.auto,
    bindHost: remote ? v.rBindHost : v.bindHost, bindPort: remote ? v.rBindPort : v.bindPort,
    ...(v.type === 'dynamic' ? {} : { destHost: remote ? v.rDestHost : v.destHost, destPort: remote ? v.rDestPort : v.destPort }),
  }
  if (!tunnelLocal(String(out.bindHost || '').trim()) && out.bindHost && !(await confirmExposed(out))) return
  try {
    const wasOn = def && tunnelOn(def.id)
    const r = await api.invoke('tunnels:save', out)
    applyTunnelList(r)
    const saved = tunnelDefs.find(x => x.id === r.id)
    if (saved && (wasOn || !def)) startTunnel(saved)
  } catch (e) { toast(errText(e), true) }
}
// Listening on another address than loopback lets other machines use the tunnel.
async function confirmExposed(d) {
  const v = await modal(t('tun.exposed_title'), [{ name: 'ok', type: 'checkbox', label: t(d.type === 'remote' ? 'tun.exposed_remote' : 'tun.exposed_local', { host: d.bindHost }) }], t('tun.exposed_ok'))
  return !!v?.ok
}
async function deleteTunnel(def) {
  const v = await modal(t('tun.delete_title'), [{ name: 'ok', type: 'checkbox', label: t('tun.delete_confirm', { name: def.name || tunnelRoute(def) }) }], t('qa.delete'))
  if (!v?.ok) return
  try { applyTunnelList(await api.invoke('tunnels:delete', def.id)) } catch (e) { toast(errText(e), true) }
}

function renderTunnels(tab) {
  tab.rpanelActions.append(hib('plus', 'tun.add', () => tunnelForm(tab, null)))
  paintTunnels(tab)
}
function paintTunnels(tab) {
  if (tab.panel !== 'tunnels') return
  const body = tab.rpanelBody
  const list = tunnelsOf(tab.server.id)
  body.replaceChildren(h('p', { className: 'dim small tunnel-intro', textContent: t('tun.intro') }))
  if (!list.length) {
    body.append(h('div', { className: 'tunnel-empty' },
      ...[['local', 'tun.ex_local'], ['dynamic', 'tun.ex_dynamic'], ['remote', 'tun.ex_remote']].map(([type, key]) =>
        h('button', { type: 'button', className: 'tunnel-example', onclick: () => tunnelForm(tab, null, type) },
          h('b', { textContent: t('tun.type_' + type) }), h('small', { textContent: t(key) })))))
    return
  }
  for (const d of list) {
    const st = tunnelState(d.id), on = tunnelOn(d.id)
    const status = st.state === 'active' ? t('tun.active', { n: st.connections || 0 })
      : st.state === 'starting' ? t('tun.starting')
      : st.state === 'error' ? errText(new Error(st.error || 'tunnel.failed')) : t('tun.stopped')
    const copy = d.type !== 'remote' && st.state === 'active'
      ? [hib('copy', 'tun.copy', e => { e.stopPropagation(); const a = hostPort(d.bindHost === '0.0.0.0' ? '127.0.0.1' : d.bindHost, st.boundPort || d.bindPort); navigator.clipboard.writeText(d.type === 'dynamic' ? 'socks5://' + a : a); toast(t('tun.copied')) })] : []
    body.append(h('div', { className: 'ps-row tunnel-row' },
      h('span', { className: 'tunnel-dot ' + st.state, title: status }),
      h('div', { className: 'svc-main' },
        h('b', { textContent: d.name || t('tun.type_' + d.type) }),
        h('small', { className: 'mono', textContent: tunnelRoute(d, st) }),
        h('small', { className: st.state === 'error' ? 'err' : 'dim', textContent: status + (d.auto ? ' · ' + t('tun.auto_short') : '') + (!tunnelLocal(d.bindHost) ? ' · ' + t('tun.exposed_short') : '') })),
      h('span', { className: 'svc-btns' }, ...copy,
        hib(on ? 'stop' : 'play', on ? 'tun.stop' : 'tun.start', e => { e.stopPropagation(); on ? stopTunnel(d) : startTunnel(d) }),
        hib('pencil', 'qa.edit', e => { e.stopPropagation(); tunnelForm(tab, d) }),
        hib('trash', 'qa.delete', e => { e.stopPropagation(); deleteTunnel(d) }))))
  }
}
