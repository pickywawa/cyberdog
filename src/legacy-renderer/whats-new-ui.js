// "What's new" tab: the release notes of every version (src/changelog.json, in English), the installed one highlighted.
// Opens by itself on the first launch of a newer version (src/whats-new.js), and from the version beside the logo.

// The inline markdown of the release notes: **bold**, `code` and [links](https://…), built as DOM nodes (no HTML).
function changelogInline(text) {
  const out = []
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g
  let last = 0, m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    if (m[1] != null) out.push(h('b', {}, ...changelogInline(m[1])))
    else if (m[2] != null) out.push(h('code', { textContent: m[2] }))
    else {
      const url = m[4]
      out.push(h('a', { href: url, textContent: m[3], onclick: e => { e.preventDefault(); api.invoke('link:open', url).catch(err => toast(errText(err), true)) } }))
    }
    last = re.lastIndex
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function changelogDate(iso) {
  const [y, mo, d] = String(iso).split('-').map(Number)
  if (!y || !mo || !d) return iso
  try { return new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(new Date(y, mo - 1, d)) } catch { return iso }
}

function paintWhatsNew(tab) {
  const { entries, current, installedOn, today } = tab.changelog
  const installedTag = installedOn && installedOn !== today
    ? t('whatsnew.installed_on', { date: changelogDate(installedOn) })
    : t('whatsnew.installed_today')
  tab.body.replaceChildren(
    h('header', { className: 'wn-head' },
      h('span', { className: 'wn-icon', innerHTML: icon('sparkles') }),
      h('div', {}, h('h2', { textContent: t('whatsnew.title') }), h('p', { className: 'note', textContent: t('whatsnew.subtitle', { version: current }) }))),
    ...entries.map(entry => {
      const installed = entry.version === current
      return h('section', { className: 'wn-version' + (installed ? ' installed' : ''), ariaCurrent: installed ? 'true' : null },
        h('div', { className: 'wn-version-head' },
          h('h3', { textContent: 'v' + entry.version }),
          ...(installed ? [h('span', { className: 'wn-tag', innerHTML: icon('check') }, installedTag)] : []),
          h('time', { dateTime: entry.date, textContent: changelogDate(entry.date) })),
        h('ul', { lang: 'en', dir: 'ltr' }, ...entry.notes.map(note => h('li', {}, ...changelogInline(note)))))
    }))
}

async function openWhatsNew(data) {
  const open = tabs.find(tb => tb.kind === 'whatsnew')
  if (open) return activate(open.id)
  if (!data) {
    try { data = await api.invoke('app:changelog') } catch (e) { return toast(errText(e), true) }
  }
  if (!data?.entries?.length) return
  const body = h('div', { className: 'wn-body' })
  const tab = {
    id: uid(), kind: 'whatsnew', panes: [], panel: null, term: null, termId: null, changelog: data, body,
    server: { id: 'whats-new', type: 'whatsnew', get name() { return t('whatsnew.title') } },
    repaint: () => paintWhatsNew(tab),
  }
  tab.el = h('div', { className: 'pane whatsnew' }, body)
  paintWhatsNew(tab)
  addTab(tab)
}

// at startup, after the restored connections, so that the tab ends up in front
async function checkWhatsNew() {
  let data
  try { data = await api.invoke('app:changelog') } catch { return }
  if (!data?.entries?.length) return // no release notes in this edition
  const label = $('#app-version')
  label.classList.add('clickable')
  label.title = t('whatsnew.title')
  label.dataset.i18nTitle = 'whatsnew.title'
  label.onclick = () => openWhatsNew()
  if (data.show) openWhatsNew(data)
}
