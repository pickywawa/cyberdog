// Integration labs (npm run test:integration): real OpenSSH daemons and a local TLS sandbox for the vault protocols.
// They need the system's sshd and ssh-keygen, so they stay out of `npm test`.
import { defineConfig } from 'vitest/config'
import unit from './vitest.config'

// a replaced list (mergeConfig would add these files to the unit tests)
export default defineConfig({
  ...unit,
  test: { ...unit.test, include: ['test/integration/**/*.test.ts'], passWithNoTests: false },
})
