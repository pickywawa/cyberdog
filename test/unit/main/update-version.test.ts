import { it } from 'vitest'
import assert from 'node:assert/strict'
import * as typed1 from '../../../src/main/features/updates/update-version'

// loose data on purpose: the modules are called untyped
const { isNewerVersion, selectUpdateAsset, openUpdatePackage, detectInstallSupport, parseSigningTeam }: any = typed1

it('update versions', async () => {
  assert.equal(isNewerVersion('v1.3.0', '1.2.9'), true)
  assert.equal(isNewerVersion('1.2.1', '1.2.0'), true)
  assert.equal(isNewerVersion('1.2.0', '1.2.0'), false)
  assert.equal(isNewerVersion('1.1.9', '1.2.0'), false)
  assert.equal(isNewerVersion('latest', '1.2.0'), false)
  assert.deepEqual(
    selectUpdateAsset(
      {
        assets: [
          {
            name: 'Cyberdog-1.3.0-mac-arm64.dmg',
            browser_download_url:
              'https://github.com/pickywawa/cyberdog/releases/download/v1.3.0/Cyberdog-1.3.0-mac-arm64.dmg',
            digest: 'sha256:abc123',
          },
        ],
      },
      'darwin',
      'arm64',
      '1.3.0',
    ),
    {
      name: 'Cyberdog-1.3.0-mac-arm64.dmg',
      url: 'https://github.com/pickywawa/cyberdog/releases/download/v1.3.0/Cyberdog-1.3.0-mac-arm64.dmg',
      digest: 'abc123',
    },
  )
  assert.equal(selectUpdateAsset({ assets: [] }, 'darwin', 'arm64', '1.3.0'), undefined)
  assert.equal(
    selectUpdateAsset(
      {
        assets: [
          {
            name: 'Cyberdog-1.3.0-portable-x64.exe',
            browser_download_url:
              'https://github.com/pickywawa/cyberdog/releases/download/v1.3.0/Cyberdog-1.3.0-portable-x64.exe',
          },
        ],
      },
      'linux',
      'x64',
      '1.3.0',
    ),
    undefined,
    'Linux never gets the Windows exe',
  )
  // Installation handoff: cancellation never opens/quits; failed DMG opening never quits.
  await (async () => {
    const calls: any[] = []
    let response = 0,
      openError = '',
      finishOpen
    const options = {
      platform: 'darwin',
      file: '/Downloads/Cyberdog.dmg',
      version: '1.4.1',
      window: {},
      t: (key, vars) => key + (vars?.version || ''),
      dialog: {
        showMessageBox: async (_, spec) => {
          calls.push('confirm')
          assert.equal(spec.cancelId, 1)
          assert(spec.message.includes('1.4.1'))
          return { response }
        },
      },
      shell: {
        openPath: async file => {
          assert.equal(file, options.file)
          calls.push('open')
          return openError
        },
      },
      app: { quit: () => calls.push('quit') },
    }
    response = 1
    await openUpdatePackage(options)
    assert.deepEqual(calls.splice(0), ['confirm'])
    response = 0
    await openUpdatePackage(options)
    assert.deepEqual(calls.splice(0), ['confirm', 'open', 'quit'])
    openError = 'Unable to mount disk image'
    await assert.rejects(openUpdatePackage(options), /Unable to mount/)
    assert.deepEqual(calls.splice(0), ['confirm', 'open'])
    openError = ''
    options.shell.openPath = () =>
      new Promise(resolve => {
        calls.push('open')
        finishOpen = resolve
      })
    const pending = openUpdatePackage(options)
    await Promise.resolve()
    assert.deepEqual(calls.splice(0), ['confirm', 'open'])
    finishOpen('')
    await pending
    assert.deepEqual(calls.splice(0), ['quit'], 'quits only after the OS accepts the DMG')
    options.shell.openPath = async () => {
      throw new Error('OS error')
    }
    await assert.rejects(openUpdatePackage(options), /OS error/)
    assert.deepEqual(calls.splice(0), ['confirm'])
    options.platform = 'win32'
    options.file = '/Downloads/Cyberdog-portable.exe'
    options.shell.openPath = async () => {
      calls.push('open')
      return ''
    }
    await openUpdatePackage(options)
    assert.deepEqual(calls, ['open'], 'portable Windows behavior is unchanged')
    console.log('ok')
  })()

  // Self-install support: which copies electron-updater may replace, and which ones install silently at quit.
  assert.equal(
    parseSigningTeam('Identifier=com.pickywawa.cyberdog\nTeamIdentifier=C68LA5KQ8J\nSealed Resources version=2'),
    'C68LA5KQ8J',
  )
  assert.equal(parseSigningTeam('Signature=adhoc\nTeamIdentifier=not set'), '', 'ad hoc builds have no team')
  assert.equal(parseSigningTeam(''), '')
  await (async () => {
    const YES = { install: true, onQuit: true }
    const NO = { install: false, onQuit: false }
    const mac = {
      platform: 'darwin',
      execPath: '/Applications/Cyberdog.app/Contents/MacOS/Cyberdog',
      canWrite: async () => true,
      signingTeam: async () => 'C68LA5KQ8J',
    }
    assert.deepEqual(await detectInstallSupport(mac), YES)
    assert.deepEqual(
      await detectInstallSupport({ ...mac, signingTeam: async () => '' }),
      NO,
      'unsigned builds keep the DMG',
    )
    assert.deepEqual(
      await detectInstallSupport({
        ...mac,
        execPath: '/private/var/folders/x/AppTranslocation/1234/d/Cyberdog.app/Contents/MacOS/Cyberdog',
      }),
      NO,
      'translocated copy',
    )
    const writable: any[] = []
    assert.deepEqual(
      await detectInstallSupport({
        ...mac,
        execPath: '/Volumes/Cyberdog 1.20.0/Cyberdog.app/Contents/MacOS/Cyberdog',
        canWrite: async dir => {
          writable.push(dir)
          return false
        },
      }),
      NO,
      'running from the DMG',
    )
    assert.deepEqual(writable, ['/Volumes/Cyberdog 1.20.0'])
    assert.deepEqual(
      await detectInstallSupport({ ...mac, canWrite: async dir => dir !== '/Applications/Cyberdog.app' }),
      NO,
      'bundle not writable',
    )
    assert.deepEqual(
      await detectInstallSupport({ ...mac, execPath: '/usr/local/bin/cyberdog' }),
      NO,
      'not inside a bundle',
    )

    assert.deepEqual(await detectInstallSupport({ platform: 'win32', env: {} }), YES, 'NSIS installer')
    assert.deepEqual(
      await detectInstallSupport({ platform: 'win32', env: { PORTABLE_EXECUTABLE_DIR: 'C:\\Tools' } }),
      NO,
      'portable exe',
    )

    const linux = type => ({
      platform: 'linux',
      env: {},
      resourcesPath: '/opt/Cyberdog/resources',
      readFile: async file => {
        assert.equal(file, '/opt/Cyberdog/resources/package-type')
        if (type == null) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
        return type + '\n'
      },
    })
    assert.deepEqual(
      await detectInstallSupport({ ...linux('deb'), env: { APPIMAGE: '/home/me/Cyberdog.AppImage' } }),
      YES,
      'the AppImage wins over a stray deb marker',
    )
    assert.deepEqual(
      await detectInstallSupport(linux('deb')),
      { install: true, onQuit: false },
      '.deb needs a password: no install at quit',
    )
    assert.deepEqual(await detectInstallSupport(linux('rpm')), NO)
    assert.deepEqual(await detectInstallSupport(linux(null)), NO)
    assert.deepEqual(await detectInstallSupport({ platform: 'freebsd' }), NO)
    console.log('ok')
  })()
})
