// Files left out of the Mac App Store package (build/electron-builder.mas.js), each replaced by its stub in
// build/mas/stubs when the rest of the app requires it. build/mas-prepare.js also generates copies of the files that
// hold <mas-omit> blocks or texts of these features (build/mas/generated).
module.exports = [
  // self-update: the App Store delivers updates
  'src/updater.js', 'src/update-version.js', '**/node_modules/electron-updater/**',
  // release notes (the "What's new" tab): they describe the GitHub edition, the App Store shows its own
  'src/changelog.json',
  // SMB (mount_smbfs) and OAuth cloud drives (local loopback listener)
  'src/smb-storage.js', 'src/cloud-drives.js', 'src/oauth.js',
  // Cyberdog account, teams, shared servers and invitation links
  'src/workspace/cloud-account.js', 'src/workspace/config.json', 'src/workspace/ui/account-ui.js', 'src/workspace/ui/shared-ui.js',
  'src/invite-links.js',
  // secret-manager integrations (external command-line tools)
  'src/workspace/secret-vaults.js', 'src/workspace/enterprise-vaults.js', 'src/workspace/rdm-reader.ps1',
  'src/workspace/assets/vaults/**', 'src/workspace/ui/vault-ui.js',
  // local terminal (a sandboxed shell would only see the app container) and SSH tunnels (local listener)
  'src/local-terminal.js', 'src/pty-helper.js', '**/node_modules/node-pty/**', 'src/tunnels-main.js', 'src/tunnels.js', 'src/tunnel-panel.js',
]
