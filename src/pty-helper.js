// node-pty starts shells on macOS and Linux through prebuilds/<platform>/spawn-helper, which npm installs without
// its execute bit ("posix_spawnp failed"). Run after npm install (postinstall), and again by the app in development.
const fs = require('fs')
const path = require('path')
function fix() {
  let dir
  try { dir = path.join(path.dirname(require.resolve('node-pty/package.json')), 'prebuilds') } catch { return }
  if (!fs.existsSync(dir)) return
  for (const platform of fs.readdirSync(dir)) {
    const helper = path.join(dir, platform, 'spawn-helper')
    try { if (fs.existsSync(helper) && !(fs.statSync(helper).mode & 0o111)) fs.chmodSync(helper, 0o755) } catch {}
  }
}
if (require.main === module) fix()
module.exports = { fix }
