// The terminal settings: the lines a terminal keeps, and which servers have their terminals logged, where.
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SettingsStore } from '../../../src/main/core/settings-store'

const userData = path.join(os.tmpdir(), 'cyberdog-settings-test')
const store = (isMas = false) => new SettingsStore(userData, isMas)

describe('terminal settings', () => {
  it('keeps 10,000 lines by default and accepts 1,000 to 100,000', () => {
    const settings = store()
    expect(settings.current.termScrollback).toBe(10000)
    settings.applyPatch({ termScrollback: 50 })
    settings.applyPatch({ termScrollback: 5000.5 })
    expect(settings.current.termScrollback).toBe(10000)
    settings.applyPatch({ termScrollback: 25000 })
    expect(settings.current.termScrollback).toBe(25000)
  })

  it('logs the terminals of every server, or of the servers that ask for it', () => {
    const settings = store()
    settings.applyPatch({
      serverLaunch: { web: { autoTerminal: false, startAction: '', termAction: '', termLog: true } },
    })
    expect(settings.current.serverLaunch.web?.termLog).toBe(true)
    expect(settings.logsTerminalsOf('web')).toBe(true)
    expect(settings.logsTerminalsOf('db')).toBe(false)
    settings.applyPatch({ termLog: true })
    expect(settings.logsTerminalsOf('db')).toBe(true)
  })

  it('writes the logs in the folder chosen, or in userData/terminal-logs', () => {
    const settings = store()
    expect(settings.termLogRoot).toBe(path.join(userData, 'terminal-logs'))
    const chosen = path.join(os.tmpdir(), 'my-logs')
    settings.applyPatch({ termLogDir: chosen })
    expect(settings.termLogRoot).toBe(chosen)
    settings.applyPatch({ termLogDir: 'relative/logs' })
    settings.applyPatch({ termLogDir: chosen + '\n' })
    expect(settings.termLogRoot).toBe(chosen)
    settings.applyPatch({ termLogDir: '' })
    expect(settings.termLogRoot).toBe(path.join(userData, 'terminal-logs'))
  })

  it('keeps the logs in its container in the Mac App Store edition', () => {
    const settings = store(true)
    settings.applyPatch({ termLogDir: path.join(os.tmpdir(), 'my-logs') })
    expect(settings.termLogRoot).toBe(path.join(userData, 'terminal-logs'))
  })

  it('forwards the SSH agent only to the servers that ask for it', () => {
    const settings = store()
    settings.applyPatch({
      serverLaunch: { web: { autoTerminal: false, startAction: '', termAction: '', agentForward: true } },
    })
    expect(settings.forwardsAgentTo('web')).toBe(true)
    expect(settings.forwardsAgentTo('db')).toBe(false)
    expect(settings.forwardsAgentTo(undefined)).toBe(false)
    settings.applyPatch({ serverLaunch: { web: { autoTerminal: false, startAction: '', termAction: '' } } })
    expect(settings.current.serverLaunch.web).toBeUndefined()
  })

  it('opens the menu on a right click in a terminal, until copying and pasting directly is chosen', () => {
    const settings = store()
    expect(settings.current.termRightClickPaste).toBe(false)
    settings.applyPatch({ termRightClickPaste: 'yes' as unknown as boolean })
    expect(settings.current.termRightClickPaste).toBe(false)
    settings.applyPatch({ termRightClickPaste: true })
    expect(settings.current.termRightClickPaste).toBe(true)
  })

  it('notifies the end of long tasks by default, until it is turned off', () => {
    const settings = store()
    expect(settings.current.notifyLongTasks).toBe(true)
    settings.applyPatch({ notifyLongTasks: false })
    expect(settings.current.notifyLongTasks).toBe(false)
  })
})
