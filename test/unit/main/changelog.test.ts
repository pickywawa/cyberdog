import { it } from 'vitest'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import * as typed1 from '../../../tools/build-changelog'
import * as typed2 from '../../../src/main/features/updates/whats-new'

// loose data on purpose: the modules are called untyped
const { parseReleaseNotes, buildChangelog }: any = typed1
const { versionLaunch, isNewer }: any = typed2

it('release notes and what is new', async () => {
  // README.md has the notes of the package.json version and src/shared/changelog.json follows it (same check as the release)
  execFileSync(process.execPath, [path.join(__dirname, '../../../tools/build-changelog.js'), '--check'], {
    stdio: 'pipe',
  })

  assert.deepEqual(
    parseReleaseNotes(
      '# Title\n- not a note\n### 2.0.0\n\n- **New**: a\n- b\n\n### 1.9.0\n- c\nEarlier notes:\n### 1.0.0\n- old',
    ),
    [
      { version: '2.0.0', notes: ['**New**: a', 'b'] },
      { version: '1.9.0', notes: ['c'] },
    ],
  )
  assert.deepEqual(
    buildChangelog({
      readme: '### 2.0.0\n- a\n### 1.9.0\n- b',
      version: '2.0.0',
      dates: { '1.9.0': '2026-01-01' },
      today: '2027-01-02',
    }),
    [
      { version: '2.0.0', date: '2027-01-02', notes: ['a'] },
      { version: '1.9.0', date: '2026-01-01', notes: ['b'] },
    ],
  )
  assert.throws(
    () => buildChangelog({ readme: '### 1.9.0\n- b', version: '2.0.0' }),
    /no release notes for 2\.0\.0/,
    'a release without its notes fails',
  )
  assert.throws(() => buildChangelog({ readme: '### 2.0.0\n\n### 1.9.0\n- b', version: '2.0.0' }), /no "- " bullet/)

  // first launch of a version
  const day = '2026-12-06'
  assert.deepEqual(versionLaunch({ lastVersion: '1.20.1', current: '1.20.1', today: day }), {
    show: false,
    patch: null,
  })
  assert.deepEqual(versionLaunch({ lastVersion: '1.20.1', current: '1.21.0', today: day }), {
    show: true,
    patch: { lastVersion: '1.21.0', installedOn: day },
  })
  assert.deepEqual(
    versionLaunch({ lastVersion: '1.21.0', current: '1.20.1', today: day }),
    { show: false, patch: { lastVersion: '1.20.1', installedOn: day } },
    'going back: no tab',
  )
  assert.equal(
    versionLaunch({ lastVersion: '', current: '1.21.0', existingUser: true, today: day }).show,
    true,
    'update from a version that did not record itself',
  )
  assert.equal(
    versionLaunch({ lastVersion: undefined, current: '1.21.0', existingUser: false, today: day }).show,
    false,
    'new installation',
  )
  assert.equal(isNewer('1.10.0', '1.9.9'), true)
  assert.equal(isNewer('1.9.9', '1.10.0'), false)
  console.log('ok')
})
