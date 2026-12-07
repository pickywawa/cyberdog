import { it } from 'vitest'
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as typed1 from '../../../src/main/features/import/client-import'
import * as typed2 from '../../../src/main/features/workspace/bastions/route-model'
import * as typed3 from '../../../src/main/features/import/import-main'

// loose data on purpose: the modules are called untyped
const imp: any = typed1
const { validate }: any = typed2
const { register }: any = typed3

it('OpenSSH ProxyJump import', async () => {
  // OpenSSH ProxyJump / ProxyCommand -W: parsed from ~/.ssh/config, then imported as a chain of bastion servers.

  // ---------- parser ----------
  const text = `Host bastion
  HostName jump.example.com
  User ops
  Port 2222
Host inner
  HostName 10.0.0.5
  ProxyJump bastion
Host db
  HostName 10.0.1.9
  User pg
  ProxyJump admin@edge.example.com:2200,bastion
Host old
  HostName 10.0.2.2
  ProxyCommand ssh -q -W %h:%p bastion
Host gate
  HostName 10.0.3.3
  ProxyCommand ssh -l root -p 2022 -W %h:%p gw.example
Host deep
  HostName 10.0.4.4
  ProxyJump inner
Host nc
  ProxyCommand nc -X 5 -x proxy:1080 %h %p
Host off
  ProxyJump none
`
  const parsed = Object.fromEntries(imp.sshConfig(text, { localUser: 'me' }).map(e => [e.name, e]))
  assert.strictEqual(parsed.bastion.jumps, undefined)
  assert.deepStrictEqual(parsed.inner.jumps, [
    { name: 'bastion', host: 'jump.example.com', port: 2222, user: 'ops', key: undefined },
  ])
  assert.deepStrictEqual(
    parsed.db.jumps.map(j => [j.name, j.host, j.port, j.user]),
    [
      ['edge.example.com', 'edge.example.com', 2200, 'admin'],
      ['bastion', 'jump.example.com', 2222, 'ops'],
    ],
  )
  assert.deepStrictEqual(
    parsed.old.jumps.map(j => j.name),
    ['bastion'],
  )
  assert.deepStrictEqual(
    parsed.deep.jumps.map(j => j.name),
    ['bastion', 'inner'],
    'the first jump host keeps its own ProxyJump',
  )
  assert.deepStrictEqual(
    parsed.gate.jumps.map(j => [j.host, j.port, j.user]),
    [['gw.example', 2022, 'root']],
  )
  assert.strictEqual(parsed.nc.jumps, undefined, 'other proxy commands are not jump hosts')
  assert.strictEqual(parsed.off.jumps, undefined)

  // ---------- import: the jump hosts become bastions, routed one through the other ----------
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberdog-proxyjump-'))
  fs.mkdirSync(path.join(home, '.ssh'))
  fs.writeFileSync(path.join(home, '.ssh', 'config'), text)
  process.env.HOME = home
  process.env.USERPROFILE = home // os.homedir() reads USERPROFILE on Windows
  const handlers = {}
  let store: any[] = [{ id: 'existing-bastion', name: 'My jump', host: 'jump.example.com', port: 2222, user: 'ops' }],
    n = 0
  register({
    ipcMain: {
      handle: (ch, fn) => {
        handlers[ch] = fn
      },
    },
    dialog: {},
    getWin: () => null,
    servers: () => store,
    groups: () => [],
    groupByName: () => null,
    addGroup: () => ({ id: 'g' }),
    saveServer: async d => {
      const s = { ...(store.find(x => x.id === d.id) || {}), ...d, id: d.id || 'id' + ++n }
      validate(s, store) // the real route rules: hops exist, no loop, at most 4
      store = [...store.filter(x => x.id !== s.id), s]
    },
    list: () => store,
  })
  await (async () => {
    const preview = await handlers['import:preview'](null, 'sshconfig')
    const byName = Object.fromEntries(preview.items.map(x => [x.name, x]))
    assert.deepStrictEqual(
      byName.db.via,
      ['edge.example.com', 'My jump'],
      'an already saved jump host is shown by its name',
    )
    const pick = ['deep', 'old', 'db'].map(k => byName[k].i)
    const res = await handlers['import:apply'](null, preview.token, pick)
    const named = h => store.find(s => s.host === h)
    // deep: bastion (saved) -> inner (created, through the bastion) -> deep
    assert.strictEqual(named('10.0.0.5').networkAccess.bastionId, 'existing-bastion')
    assert.strictEqual(named('10.0.4.4').networkAccess.bastionId, named('10.0.0.5').id)
    assert.strictEqual(named('10.0.2.2').networkAccess.bastionId, 'existing-bastion')
    // db would need the saved bastion to go through edge.example.com: reported, nothing created or changed
    assert.deepStrictEqual(res.failed, [{ name: 'db', error: 'imp.route_conflict' }])
    assert.strictEqual(named('edge.example.com'), undefined)
    assert.strictEqual(named('jump.example.com').networkAccess, undefined)
    assert.strictEqual(res.added, 2)
    assert.strictEqual(res.bastions, 1, 'only inner had to be created')
    fs.rmSync(home, { recursive: true, force: true })
    console.log('ok')
  })()
})
