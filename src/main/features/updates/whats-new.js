// "What's new" tab: opened on the first launch of a newer version, whether the update installed itself or not.
// settings.lastVersion is the version that last ran, settings.installedOn the day it first ran (local YYYY-MM-DD).

const parse = v => { const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || '')); return m ? m.slice(1).map(Number) : null }
function isNewer(a, b) {
  const x = parse(a), y = parse(b)
  if (!x || !y) return false
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// existingUser: Cyberdog ran on this computer before versions recorded lastVersion (its settings or window state
// were already saved), so a missing lastVersion means an update rather than a new installation.
// Returns { show, patch }: patch holds the settings to save, null when nothing changed.
function versionLaunch({ lastVersion, current, existingUser, today = localDate() }) {
  if (lastVersion === current) return { show: false, patch: null }
  const show = lastVersion ? isNewer(current, lastVersion) : !!existingUser
  return { show, patch: { lastVersion: current, installedOn: today } }
}

if (typeof module !== 'undefined') module.exports = { versionLaunch, isNewer, localDate }
