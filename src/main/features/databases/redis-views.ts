// The Redis views of the database panel: a fixed set of commands, built in databases.js.
import * as redisModel from '../../../shared/databases/redis'
import type { DbTarget } from './db-client'

type Args = Record<string, unknown> & { db?: string }
type Reply = unknown
type ErrorReply = { error?: string } | null | undefined

const MAX_KEYS = 1000
const MAX_KEY_LENGTH = 4096
const R = redisModel.REDIS

const parse = (text: string | undefined): Reply => redisModel.parseRedis(text ?? '')

function failed(reply: Reply): void {
  const error = (reply as ErrorReply)?.error
  if (error) throw new Error(error)
}

async function keys(target: DbTarget, a: Args) {
  const [scan] = await target.client.redis(
    target,
    R.keys(a.pattern as string | undefined, a.cursor as string | undefined, a.count as number | undefined),
    { db: a.db },
  )
  const reply = parse(scan)
  if (!Array.isArray(reply)) throw new Error((reply as ErrorReply)?.error || String(reply))
  const names = ((reply[1] as string[] | undefined) || []).slice(0, MAX_KEYS)
  const meta = names.length ? await target.client.redis(target, R.meta(names), { db: a.db }) : []
  return {
    cursor: reply[0] as unknown,
    keys: names.map((key, i) => ({ key, type: parse(meta[i * 2]), ttl: parse(meta[i * 2 + 1]) })),
  }
}

/** A key's type, expiry, memory and value (the command that fits its type). */
async function key(target: DbTarget, a: Args) {
  if (typeof a.key !== 'string' || a.key.length > MAX_KEY_LENGTH) throw new Error('invalid key')
  const parts = (await target.client.redis(target, R.key(a.key), { db: a.db })).map(text => parse(text))
  const [type, ttl, memory, get, hash, list, set, zset, stream, ...lengths] = parts
  const values: Record<string, Reply> = {
    string: get,
    hash,
    list,
    set: Array.isArray(set) ? set[1] : set,
    zset,
    stream,
  }
  const kinds = ['string', 'hash', 'list', 'set', 'zset', 'stream']
  const index = kinds.indexOf(String(type))
  if (index < 0) return { type, ttl, memory, value: null, length: null }
  return { type, ttl, memory, value: values[String(type)] ?? null, length: lengths[index] ?? null }
}

export async function redisView(target: DbTarget, op: string, a: Args) {
  const one = async (commands: redisModel.RedisCommand[]) => parse((await target.client.redis(target, commands))[0])
  switch (op) {
    case 'overview':
      return { info: redisModel.parseInfo(await one(R.overview())) }
    case 'keys':
      return keys(target, a)
    case 'key':
      return key(target, a)
    case 'activity':
      return { clients: redisModel.parseClients(await one(R.activity())) }
    case 'kill': {
      failed(await one(R.kill(a.pid)))
      return { ok: true }
    }
    case 'users': {
      const reply = await one(R.users())
      failed(reply)
      return { users: (Array.isArray(reply) ? reply : [reply]).filter(Boolean) }
    }
    default:
      throw new Error('invalid operation')
  }
}
