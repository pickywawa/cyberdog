// The history of the terminal commands: what is typed is followed until Enter, the screen settles what was edited
// in ways that cannot be followed, and what the shell does not echo is never kept.
import { describe, expect, it } from 'vitest'
import {
  afterPrompt,
  commandOf,
  InputLine,
  isPromptLine,
  matching,
  remember,
} from '../../../src/renderer/src/features/terminal/command-history'

describe('InputLine', () => {
  it('ends the line on Enter with what was typed, backspaces applied', () => {
    const line = new InputLine()
    expect(line.feed('ls -lx')).toBeNull()
    expect(line.feed('\x7fa\r')).toEqual({ text: 'ls -la', reliable: true })
    expect(line.text).toBe('')
  })

  it('marks the line unreliable after an arrow or Tab, until Enter', () => {
    const line = new InputLine()
    line.feed('git che\t')
    expect(line.feed('\r')).toEqual({ text: 'git che', reliable: false })
    line.feed('\x1b[A')
    expect(line.feed('\r')?.reliable).toBe(false)
    expect(line.feed('pwd\r')).toEqual({ text: 'pwd', reliable: true })
  })

  it('starts again after Ctrl+C or Ctrl+U', () => {
    const line = new InputLine()
    line.feed('rm -rf /tmp/x\x03')
    expect(line.feed('uptime\r')).toEqual({ text: 'uptime', reliable: true })
    line.feed('\x1b[Abad\x15')
    expect(line.feed('df -h\r')).toEqual({ text: 'df -h', reliable: true })
  })
})

describe('commandOf', () => {
  it('keeps a command typed and shown on the screen', () => {
    expect(commandOf({ text: 'ls -la', reliable: true }, 'user@web:~$ ls -la')).toBe('ls -la')
  })

  it('reads the command after the prompt when the line was edited', () => {
    expect(commandOf({ text: 'git ch', reliable: false }, 'user@web:~/app$ git checkout main')).toBe(
      'git checkout main',
    )
    expect(afterPrompt('[root@db ~]# systemctl status nginx')).toBe('systemctl status nginx')
    expect(afterPrompt('no prompt here')).toBeNull()
  })

  it('never keeps what the screen does not show (a password)', () => {
    expect(commandOf({ text: 'hunter2', reliable: true }, '[sudo] password for user:')).toBeNull()
  })

  it('does not keep a command typed with a space first', () => {
    expect(commandOf({ text: ' export TOKEN=abc', reliable: true }, '$  export TOKEN=abc')).toBeNull()
  })
})

describe('history list', () => {
  it('puts the last command first, once, and keeps at most the maximum', () => {
    expect(remember(['b', 'a', 'c'], 'a')).toEqual(['a', 'b', 'c'])
    expect(remember(['b', 'c'], 'a', 2)).toEqual(['a', 'b'])
  })

  it('matches every word of the query in the label or the text, any order or case', () => {
    const items = [
      { label: 'Restart nginx', text: 'sudo systemctl restart nginx' },
      { label: '', text: 'docker ps -a' },
    ]
    expect(matching(items, 'NGINX restart')).toEqual([items[0]])
    expect(matching(items, '')).toEqual(items)
  })

  it('recognizes a line waiting at a prompt', () => {
    expect(isPromptLine('user@web:~$ ')).toBe(true)
    expect(isPromptLine('root@db:/# ')).toBe(true)
    expect(isPromptLine('Downloading 45%')).toBe(false)
  })
})
