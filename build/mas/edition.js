// The Mac App Store edition: what the App Sandbox does not allow (self-update, release notes, account and teams,
// invitation links, secret vaults, SMB and OAuth cloud drives, local terminal, SSH tunnels,
// opening a server in the Finder) stays out of its package,
// code and texts alike. Used by build-tools/mas-edition.ts (the bundles) and build/mas-check.js (the result).

/** source modules (from the repository root) replaced by build/mas/stubs/<stub> */
const STUBS = {
  'src/main/features/updates/updater.ts': 'updater.ts',
  'src/shared/changelog.json': 'changelog.json',
  'src/main/features/storage/smb-storage.ts': 'smb-storage.ts',
  'src/main/features/storage/cloud-drives.ts': 'cloud-drives.ts',
  'src/main/features/storage/oauth.ts': 'oauth.ts',
  'src/main/features/workspace/cloud/cloud-account.ts': 'cloud-account.ts',
  'src/main/features/workspace/config.json': 'cloud-config.json',
  'src/main/features/workspace/invite-links.ts': 'invite-links.ts',
  'src/main/features/workspace/vaults/secret-vaults.ts': 'secret-vaults.ts',
  'src/main/features/terminal/local-terminal.ts': 'local-terminal.ts',
  'src/main/features/tunnels/tunnel-service.ts': 'tunnel-service.ts',
  'src/main/features/files/system-open.ts': 'system-open.ts',
}

/** folders of assets of those features (the logos of the vaults) */
const REMOVED_ASSETS = ['src/renderer/src/assets/vaults/']

/** the texts of those features, pruned from the translation catalog */
const REMOVED_KEYS = [
  /^update\./,
  /^whatsnew\./,
  /^settings\.(tab\.updates|auto_download|update_.+|config_path.*|config_help|copy_confirm|vaults.*|desc\.(updates|vaults|account))$/,
  /^config\.unavailable$/,
  /^type\.(smb|dropbox|onedrive|gdrive)$/,
  /^f\.reset_auth$/,
  /^(account|team|space|shared|history|vault|invite)[._]/,
  /^(tun|tunnel|lterm)\./,
  /^bar\.tunnels$/,
  /^launch\.agent_forward/,
  /^sysopen\./,
]

const isRemovedKey = key => REMOVED_KEYS.some(pattern => pattern.test(key))

/** words the package must not contain (App Review 2.3.1 and 5.6: no hidden or dormant features) */
const FORBIDDEN = /<\/?mas-(omit|only)>|MAS_HIDDEN|app ?store|premium|paywall|in-app purchase|supabase/i

/** and that its texts must not use either ("subscription" is also a word of the libraries' code) */
const FORBIDDEN_TEXT = new RegExp(FORBIDDEN.source + '|subscription', 'i')

/** modules that must not be required by the bundles of this edition */
const FORBIDDEN_MODULES = ['electron-updater', 'node-pty', 'mount_smbfs', 'rdm-reader']

/**
 * The source as this edition ships it: `// <mas-omit>` … `// </mas-omit>` blocks (also inline
 * `/* <mas-omit> *\/ … /* </mas-omit> *\/`) are dropped, `// <mas-only> code` lines keep their code.
 */
function stripMarkers(text, file) {
  const inlineFree = text.replace(/\/\*\s*<mas-omit>\s*\*\/[\s\S]*?\/\*\s*<\/mas-omit>\s*\*\//g, '')
  const kept = []
  let open = 0
  inlineFree.split('\n').forEach((line, index) => {
    if (/<mas-omit>/.test(line)) {
      if (open) throw new Error(`mas edition: nested <mas-omit> in ${file}:${index + 1}`)
      open = index + 1
      return
    }
    if (/<\/mas-omit>/.test(line)) {
      if (!open) throw new Error(`mas edition: stray </mas-omit> in ${file}:${index + 1}`)
      open = 0
      return
    }
    if (open) return
    const only = /^(\s*)\/\/ <mas-only> (.*)$/.exec(line)
    kept.push(only ? only[1] + only[2] : line)
  })
  if (open) throw new Error(`mas edition: unclosed <mas-omit> in ${file}:${open}`)
  return kept.join('\n')
}

/** a catalog of src/shared/i18n/locales without the texts of the removed features */
function pruneCatalog(json, file) {
  const kept = Object.entries(JSON.parse(json)).filter(([key]) => !isRemovedKey(key))
  for (const [key, text] of kept) {
    const word = FORBIDDEN_TEXT.exec(text)
    if (word) throw new Error(`mas edition: "${word[0]}" in the text ${key}, ${file}`)
  }
  return JSON.stringify(Object.fromEntries(kept), null, 2) + '\n'
}

module.exports = {
  STUBS,
  REMOVED_ASSETS,
  REMOVED_KEYS,
  isRemovedKey,
  FORBIDDEN,
  FORBIDDEN_TEXT,
  FORBIDDEN_MODULES,
  stripMarkers,
  pruneCatalog,
}
