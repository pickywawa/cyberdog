// Starts Cyberdog with a throw-away profile: appData must be set before the application's main module loads,
// because the main process forces userData to <appData>/Cyberdog.
const { app } = require('electron')
const path = require('node:path')

const profile = process.env.CYBERDOG_E2E_PROFILE
if (!profile) throw new Error('CYBERDOG_E2E_PROFILE is required')
app.setPath('appData', profile)
// the launcher is the Electron entry: the version must still be the application's
app.setVersion(require('../../package.json').version)

const entry = process.env.CYBERDOG_E2E_MAIN || path.resolve(__dirname, '../..', require('../../package.json').main)
try {
  require(entry)
} catch (error) {
  // fail fast: otherwise the test runner waits for a window that never opens
  console.error(error)
  app.exit(1)
}
