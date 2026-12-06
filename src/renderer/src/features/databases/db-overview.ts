// The overview of an instance: tiles of version, uptime, connections, size… read from INFO (Redis) or from the
// overview queries (PostgreSQL, MySQL).
import type { DbInstance, DbResult } from '@shared/ops/types'
import type { Translate } from '../../i18n'
import { databaseTools } from '../../services/shared-modules'
import { uptimeText } from '../dashboard/health'
import { sizeOf } from '../explorer/file-format'
import { firstRow, numberText } from './db-format'

export interface Tile {
  label: string
  value: string | null
  sub?: string
}

export interface DbOverview extends Partial<DbResult> {
  /** Redis: the fields of INFO */
  info?: Record<string, string>
}

interface Reader {
  t: Translate
  lang: string
}

const dateText = (ms: number, lang: string): string => new Date(ms).toLocaleString(lang)
const sizeText = (value: unknown): string | null => (value != null && value !== '' ? sizeOf(Number(value)) : null)

/** Redis: version, uptime and clients */
function redisServer(info: Record<string, string>, { t, lang }: Reader): Tile[] {
  return [
    { label: t('db.ov.version'), value: info.redis_version ?? info.valkey_version ?? null, sub: info.redis_mode },
    { label: t('db.ov.uptime'), value: info.uptime_in_seconds ? uptimeText(+info.uptime_in_seconds, t) : null },
    {
      label: t('db.ov.clients'),
      value: numberText(info.connected_clients, lang),
      sub: info.maxclients ? t('db.ov.max', { n: numberText(info.maxclients, lang) }) : '',
    },
  ]
}

function redisTiles(info: Record<string, string>, reader: Reader): Tile[] {
  const { t, lang } = reader
  const spaces = databaseTools.keyspace(info)
  const keys = spaces.reduce((n, space) => n + (space.keys ?? 0), 0)
  const limited = info.maxmemory_human && info.maxmemory !== '0'
  const replicas = info.connected_slaves && info.connected_slaves !== '0'
  const saved = Number(info.rdb_last_save_time)
  return [
    ...redisServer(info, reader),
    {
      label: t('db.ov.memory'),
      value: info.used_memory_human ?? null,
      sub: limited ? t('db.ov.max', { n: info.maxmemory_human }) : t('db.ov.nolimit'),
    },
    {
      label: t('db.ov.keys'),
      value: numberText(keys, lang),
      sub: spaces.map(space => `db${space.name}: ${numberText(space.keys, lang)}`).join(' · '),
    },
    {
      label: t('db.ov.role'),
      value: info.role ?? null,
      sub: replicas ? t('db.ov.replicas', { n: info.connected_slaves }) : '',
    },
    {
      label: t('db.ov.saved'),
      value: saved ? dateText(saved * 1000, lang) : null,
      sub: info.aof_enabled === '1' ? 'AOF' : 'RDB',
    },
    {
      label: t('db.ov.ops'),
      value: numberText(info.instantaneous_ops_per_sec, lang),
      sub: t('db.ov.per_sec'),
    },
  ]
}

function postgresTiles(overview: DbOverview, { t, lang }: Reader): Tile[] {
  const row = firstRow(overview.results?.[0])
  const started = row.started ? Date.parse(row.started) : 0
  return [
    { label: t('db.ov.version'), value: row.version ?? null },
    {
      label: t('db.ov.uptime'),
      value: started ? uptimeText((Date.now() - started) / 1000, t) : null,
      sub: started ? dateText(started, lang) : '',
    },
    {
      label: t('db.ov.connections'),
      value: numberText(row.connections, lang),
      sub: t('db.ov.max', { n: numberText(row.max_connections, lang) }),
    },
    { label: t('db.ov.size'), value: sizeText(row.size) },
    { label: t('db.ov.cache'), value: row.cache_hit ? row.cache_hit + ' %' : null },
    { label: t('db.ov.login'), value: row.login ?? null, sub: row.superuser === 't' ? t('db.ov.superuser') : '' },
  ]
}

function mysqlTiles(overview: DbOverview, { t, lang }: Reader): Tile[] {
  const [variables, statusTable, sizeTable] = overview.results ?? []
  const row = firstRow(variables)
  const status = Object.fromEntries((statusTable?.rows ?? []).map(([key, value]) => [key ?? '', value]))
  return [
    { label: t('db.ov.version'), value: row.version ?? null },
    { label: t('db.ov.uptime'), value: status.Uptime ? uptimeText(+status.Uptime, t) : null },
    {
      label: t('db.ov.connections'),
      value: numberText(status.Threads_connected, lang),
      sub: t('db.ov.max', { n: numberText(row.max_connections, lang) }),
    },
    { label: t('db.ov.size'), value: sizeText(firstRow(sizeTable).size) },
    {
      label: t('db.ov.queries'),
      value: numberText(status.Questions, lang),
      sub: status.Slow_queries ? t('db.ov.slow', { n: numberText(status.Slow_queries, lang) }) : '',
    },
    { label: t('db.ov.login'), value: row.login ?? null },
  ]
}

function sourceTile(instance: DbInstance, t: Translate): Tile {
  const value =
    instance.source === 'docker' ? 'Docker · ' + instance.container : t('db.service') + ' · :' + instance.port
  return { label: t('db.ov.source'), value, sub: instance.image ?? instance.cluster ?? instance.unit ?? '' }
}

export function overviewTiles(instance: DbInstance, overview: DbOverview, reader: Reader): Tile[] {
  const tiles = {
    redis: () => redisTiles(overview.info ?? {}, reader),
    postgres: () => postgresTiles(overview, reader),
    mysql: () => mysqlTiles(overview, reader),
  }[instance.engine]()
  return [...tiles, sourceTile(instance, reader.t)]
}
