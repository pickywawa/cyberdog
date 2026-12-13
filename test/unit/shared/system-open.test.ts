import { describe, expect, it } from 'vitest'
import { appleScriptString, mountScript, systemOpen, systemOpenLabel } from '../../../src/shared/files/system-open'

const ssh = { type: 'ssh' as const, host: 'web.example.com', port: 22, user: 'deploy' }
const smb = { type: 'smb' as const, host: 'nas.local', port: 445, user: 'alice', bucket: 'Team Files', domain: 'CORP' }
const dav = {
  type: 'webdav' as const,
  host: 'cloud.example.com',
  port: 443,
  user: 'bob',
  url: 'https://cloud.example.com/remote.php/dav',
}

describe('systemOpen', () => {
  it('opens an SMB share in the Finder through an smb:// URL', () => {
    expect(systemOpen(smb, 'darwin', '/docs/Q1 report')).toEqual({
      kind: 'url',
      url: 'smb://CORP;alice@nas.local/Team%20Files/docs/Q1%20report',
    })
  })

  it('opens an SMB share in File Explorer through a UNC path', () => {
    expect(systemOpen(smb, 'win32', '/docs/a')).toEqual({ kind: 'unc', path: '\\\\nas.local\\Team Files\\docs\\a' })
  })

  it('offers no SMB share on another port to File Explorer, which only reaches port 445', () => {
    expect(systemOpen({ ...smb, port: 1445 }, 'win32')).toBeNull()
  })

  it('mounts WebDAV with AppleScript on macOS, then opens the folder inside the volume', () => {
    expect(systemOpen(dav, 'darwin', '/Photos')).toEqual({
      kind: 'mount',
      url: 'https://cloud.example.com/remote.php/dav',
      user: 'bob',
      path: '/Photos',
    })
  })

  it('opens WebDAV over HTTPS in File Explorer through the WebClient UNC path', () => {
    expect(systemOpen(dav, 'win32', '/Photos')).toEqual({
      kind: 'unc',
      path: '\\\\cloud.example.com@SSL\\DavWWWRoot\\remote.php\\dav\\Photos',
    })
  })

  it('keeps the port of a WebDAV server in its UNC path', () => {
    const plain = { ...dav, url: 'http://10.0.0.5:8080/dav' }
    expect(systemOpen(plain, 'win32')).toEqual({ kind: 'unc', path: '\\\\10.0.0.5@8080\\DavWWWRoot\\dav' })
  })

  it('opens WebDAV in Linux file managers through a davs:// URL', () => {
    expect(systemOpen(dav, 'linux', '/a b')).toEqual({
      kind: 'url',
      url: 'davs://bob@cloud.example.com/remote.php/dav/a%20b',
    })
  })

  it('opens SFTP in Linux file managers only', () => {
    expect(systemOpen({ ...ssh, port: 2222 }, 'linux', '/var/www')).toEqual({
      kind: 'url',
      url: 'sftp://deploy@web.example.com:2222/var/www',
    })
    expect(systemOpen(ssh, 'darwin')).toBeNull()
    expect(systemOpen(ssh, 'win32')).toBeNull()
  })

  it('opens plain FTP on Linux, not FTPS', () => {
    const ftp = { type: 'ftp' as const, host: 'ftp.example.com', port: 21, user: 'u', security: 'none' }
    expect(systemOpen(ftp, 'linux', '/pub')).toEqual({ kind: 'url', url: 'ftp://u@ftp.example.com/pub' })
    expect(systemOpen({ ...ftp, security: 'explicit' }, 'linux')).toBeNull()
  })

  it.each([
    ['a bastion', { ...ssh, networkAccess: { mode: 'bastion' } }],
    ['a proxy', { ...dav, proxyType: 'socks5' as const }],
    ['a bearer token', { ...dav, authMethod: 'bearer' }],
    ['an untrusted certificate', { ...dav, insecureTls: true }],
  ])('offers nothing for a server reached through %s', (_, server) => {
    expect(systemOpen(server, 'linux')).toBeNull()
  })

  it.each(['s3', 'azure', 'gdrive'] as const)('offers nothing for %s, which no file manager mounts', type => {
    expect(systemOpen({ type, host: 'x.example.com', port: 443 }, 'linux')).toBeNull()
  })

  it('never leaves the share with .. segments', () => {
    expect(systemOpen(smb, 'linux', '/../../etc')).toEqual({
      kind: 'url',
      url: 'smb://CORP;alice@nas.local/Team%20Files/etc',
    })
  })
})

describe('the macOS WebDAV mount script', () => {
  it('quotes the URL and the user as AppleScript strings', () => {
    expect(appleScriptString('a"b\\c')).toBe('"a\\"b\\\\c"')
    expect(mountScript('https://h/dav', 'bob')).toBe('POSIX path of (mount volume "https://h/dav" as user name "bob")')
  })

  it('lets the system ask for the user when none is saved', () => {
    expect(mountScript('https://h/dav', '')).toBe('POSIX path of (mount volume "https://h/dav")')
  })
})

describe('systemOpenLabel', () => {
  it('names the file manager of each system', () => {
    expect([systemOpenLabel('darwin'), systemOpenLabel('win32'), systemOpenLabel('linux')]).toEqual([
      'sysopen.finder',
      'sysopen.explorer',
      'sysopen.files',
    ])
  })
})
