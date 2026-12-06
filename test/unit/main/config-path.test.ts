import { it } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { hasCyberdogConfig, copyCyberdogConfig, initializeUserData } from '../../../src/main/core/config-path'

it('config folder', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-config-test-'))
  const source = path.join(root, 'source')
  const target = path.join(root, 'target')
  fs.mkdirSync(path.join(source, 'servers'), { recursive: true })
  fs.mkdirSync(path.join(source, 'actions'), { recursive: true })
  fs.writeFileSync(path.join(source, 'servers', 'server.json'), '{"name":"server"}')
  fs.writeFileSync(path.join(source, 'actions', 'action.json'), '{"name":"deploy"}')
  fs.writeFileSync(path.join(source, 'groups.json'), '[]')
  fs.writeFileSync(path.join(source, 'paths.json'), '[]')
  fs.writeFileSync(path.join(source, 'log-favorites.json'), '[]')
  fs.mkdirSync(target)
  fs.writeFileSync(path.join(target, 'unrelated.txt'), 'keep')

  assert.equal(hasCyberdogConfig(target), false)
  copyCyberdogConfig(source, target)
  assert.equal(hasCyberdogConfig(target), true)
  assert.equal(fs.readFileSync(path.join(target, 'unrelated.txt'), 'utf8'), 'keep')
  assert.equal(fs.readFileSync(path.join(target, 'servers', 'server.json'), 'utf8'), '{"name":"server"}')
  assert.equal(fs.readFileSync(path.join(target, 'actions', 'action.json'), 'utf8'), '{"name":"deploy"}')
  assert.equal(fs.readFileSync(path.join(target, 'paths.json'), 'utf8'), '[]')
  assert.equal(fs.readFileSync(path.join(target, 'log-favorites.json'), 'utf8'), '[]')

  const appData = path.join(root, 'fresh-install')
  let userData
  const mockApp = {
    getPath: name => {
      assert.equal(name, 'appData')
      return appData
    },
    setPath: (name, dir) => {
      assert.equal(name, 'userData')
      assert(fs.statSync(dir).isDirectory(), 'Electron setPath requires an existing directory')
      userData = dir
    },
  }
  initializeUserData(mockApp)
  const pathsFile = path.join(userData, 'paths.json')
  fs.writeFileSync(pathsFile, '[{"path":"/srv"}]')
  initializeUserData(mockApp)
  assert.equal(fs.readFileSync(pathsFile, 'utf8'), '[{"path":"/srv"}]', 'relaunches and updates preserve stored data')
  fs.rmSync(root, { recursive: true })
  console.log('ok')
})
