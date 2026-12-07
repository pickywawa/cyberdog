// An attempt to open a route (route-session) and the questions it asks the user on the way: a host key to trust,
// a password, a one-time code… Each question waits for the window's answer, or expires.
import crypto from 'node:crypto'
import type { Duplex } from 'node:stream'
import type { RouteServer } from './route-model'

export type Role = 'bastion' | 'target'

export interface Prompt {
  prompt: string
  echo: boolean
}

/** the user's answer to a question */
export interface Answer {
  accept: true
  responses?: string[]
}

/** ssh2's keyboard-interactive event */
/* eslint-disable max-params -- ssh2's signature */
type KeyboardListener = (
  name: string,
  instructions: string,
  lang: string,
  prompts: Prompt[],
  finish: (answers: string[]) => void,
) => void
/* eslint-enable max-params */

/** what is used of an ssh2 Client */
export interface HopClient {
  on(event: 'error', listener: (e: Error & { level?: string }) => void): unknown
  on(event: 'close' | 'ready', listener: () => void): unknown
  on(event: 'keyboard-interactive', listener: KeyboardListener): unknown
  connect(config: object): unknown
  end(): unknown
  destroy(): unknown
  forwardOut(
    srcIP: string,
    srcPort: number,
    dstIP: string,
    dstPort: number,
    cb: (e: Error | undefined, ch: Duplex) => void,
  ): unknown
  sftp(cb: (e: Error | undefined, sftp: { end(): void } | undefined) => void): unknown
  routeAttemptId?: string
  connectMs?: number
  routeDescription?: { bastionId?: string; name: string; hops: { id?: string; name?: string }[] }
}

export interface RouteSession {
  id: string
  target: RouteServer
  started: number
  clients: HopClient[]
  channels: Duplex[]
  /** what rejects the steps under way when the session stops */
  waiters: Set<(e: Error) => void>
  closed: boolean
  hops?: RouteServer[]
  role?: Role
  /** the server being dialled */
  current?: RouteServer
  permissionTimer?: NodeJS.Timeout
  recheck?: NodeJS.Timeout
  rechecking?: boolean
  ready?: boolean
}

export type Send = (channel: string, payload: Record<string, unknown>) => void

interface Challenge {
  session: RouteSession
  timer: NodeJS.Timeout
  resolve(answer: Answer): void
  reject(e: Error): void
}

const fail = (code: string): never => {
  throw new Error(code)
}

/** at most ten answers of at most 4096 characters */
const validResponses = (r: unknown): boolean =>
  r === undefined || (Array.isArray(r) && r.length <= 10 && r.every(v => typeof v === 'string' && v.length <= 4096))

export class Challenges {
  private readonly open = new Map<string, Challenge>()

  constructor(
    private readonly send: Send,
    private readonly timeout: number,
  ) {}

  private close(id: string, c: Challenge): void {
    clearTimeout(c.timer)
    this.open.delete(id)
  }

  /** asks the window; type: trust (a host key) or authentication (prompts) */
  ask(s: RouteSession, role: Role, type: string, data: Record<string, unknown>): Promise<Answer> {
    if (s.closed) return Promise.reject(new Error('bastion.cancelled'))
    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID()
      const timer = setTimeout(() => {
        this.open.delete(id)
        this.send('bastions:challenge-closed', { id })
        reject(new Error('bastion.prompt_expired'))
      }, this.timeout)
      this.open.set(id, { session: s, timer, reject, resolve })
      const endpoint = role === 'bastion' ? (s.current || s.hops?.[0])?.host : s.target.host
      this.send('bastions:challenge', { id, attemptId: s.id, serverId: s.target.id, role, type, endpoint, ...data })
    })
  }

  /** the window's answer: { accept: true, responses? } or a refusal */
  respond(id: string, value: unknown): void {
    const c = this.open.get(id)
    if (!c) return fail('bastion.expired_challenge')
    if (!value || typeof value !== 'object') return fail('bastion.invalid_response')
    const answer = value as { accept?: unknown; responses?: unknown }
    if (answer.accept !== true) {
      this.close(id, c)
      c.reject(new Error('bastion.cancelled'))
      return
    }
    if (!validResponses(answer.responses)) return fail('bastion.invalid_response')
    this.close(id, c)
    c.resolve(answer as Answer)
  }

  /** the questions of a session that stops */
  closeFor(s: RouteSession, reason: string): void {
    for (const [id, c] of this.open) {
      if (c.session !== s) continue
      this.close(id, c)
      c.reject(new Error(reason))
      this.send('bastions:challenge-closed', { id })
    }
  }
}
