// What the import preview says about the servers found: their address line and why passwords were not recovered.
import { t } from '../../i18n'
import type { ImportItem, ImportPreview } from './client-import'

export type NoteKind = 'ok' | 'warn' | 'dim'

function lockedNote(preview: ImportPreview, n: number): string {
  return ['filezilla', 'winscp'].includes(preview.id)
    ? t(`imp.pw_locked_${preview.id}`, { n })
    : t('imp.pw_locked', { n })
}

/** Why passwords were not recovered, in the words of the source. */
export function passwordNotes(preview: ImportPreview): Array<[NoteKind, string]> {
  const count = (state: ImportItem['pw']) => preview.items.filter(item => item.pw === state).length
  const notes: Array<[NoteKind, string, number]> = [
    ['ok', t('imp.pw_ok', { n: count('ok') }), count('ok')],
    ['warn', t(`imp.pw_external_${preview.id}`, { n: count('external') }), count('external')],
    ['warn', lockedNote(preview, count('locked')), count('locked')],
    ['warn', t('imp.pw_legacy', { n: count('legacy') }), count('legacy')],
    ['dim', t('imp.pw_none', { n: count('none') }), count('none')],
  ]
  return notes.filter(([, , n]) => n > 0).map(([kind, text]) => [kind, text])
}

function portSuffix(item: ImportItem): string {
  if (item.type === 'ssh') return item.port !== 22 ? ':' + item.port : ''
  return item.port && !item.host.includes('://') ? ':' + item.port : ''
}

/** The line under a server: address, kind, group, the server it updates, its route, a key left behind. */
export function itemDetail(item: ImportItem): string {
  return [
    `${item.user ? item.user + '@' : ''}${item.host}${portSuffix(item)}`,
    t('type.' + item.type),
    item.group,
    item.status === 'existing' && item.existingName !== item.name ? '↺ ' + item.existingName : '',
    item.via?.length ? '↪ ' + t('imp.via', { route: item.via.join(' → ') }) : '',
    item.keyDropped ? t('imp.key_dropped') : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
