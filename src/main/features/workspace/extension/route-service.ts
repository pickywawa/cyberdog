// Bastions in the workspace: where a route's servers come from (saved, shared, pinned, or a draft being tested), the
// checks before a server is saved or deleted, and the channels of the window's route prompts.
import crypto from 'node:crypto'
import type { DialDeps } from '../bastions/hop-dial'
import { access, bastionOf, chain, validate, type NetworkAccess, type RouteServer } from '../bastions/route-model'
import { createRoutes, type RoutePlan, type Routes } from '../bastions/routes'
import type { CloudServer } from '../cloud/cloud-account'
import type { Workspace, WsServer } from './workspace-state'

export interface RouteService {
  routes: Routes
  validateServer(d: Record<string, unknown>): Promise<NetworkAccess>
  beforeDeleteServer(id: string): void
}

/** a server typed in the form: tested before it is saved, with the password typed for the test */
type Draft = WsServer & { testPassword?: string }

/** drafts are only ever opened by a connection test (bastions:test) */
type Drafts = WeakSet<object>

const sameEndpoint = (a: Record<string, unknown>, b: Record<string, unknown>): boolean =>
  ['host', 'port', 'user'].every(k => String(a[k]) === String(b[k]))

/** routes that would loop or get too long once a server changes */
const LENGTH_ERRORS = ['bastion.loop', 'bastion.too_many_hops']

/** who may use bastions: everyone, for now */
const authorizeRoutes = async (): Promise<void> => {}

async function resolveRoute(w: Workspace, drafts: Drafts, target: RouteServer): Promise<RoutePlan> {
  const draft = drafts.has(target)
  if (draft && access(target.networkAccess).mode === 'direct') return { target, hops: [] }
  if (target.teamId && !draft) return (await w.cloud.getRoute(String(target.id))) as RoutePlan
  const source = draft ? target : w.local(target.id)
  if (!source) throw new Error('bastion.missing')
  if (source.teamId) return (await w.cloud.getRouteForDraft(source as CloudServer)) as RoutePlan
  const hops = chain(source, [...w.d.servers, ...w.vaultPins()] as RouteServer[])
  if (!hops.length) throw new Error('bastion.missing')
  return { target: source, hops }
}

function routesFor(w: Workspace, drafts: Drafts): Routes {
  const { d } = w
  return createRoutes({
    Client: d.ssh.Client as DialDeps['Client'],
    utils: d.ssh.utils as DialDeps['utils'],
    authorize: authorizeRoutes,
    resolve: target => resolveRoute(w, drafts, target),
    credentials: async s => {
      const auth = await d.credentials(s as WsServer)
      const { testPassword } = s as Draft
      if (testPassword) auth.password = testPassword
      return auth
    },
    send: d.send,
    storage: d.host.safeStorage,
    directory: d.host.userData,
  })
}

/** A bastion that becomes routed lengthens the routes going through it: none may loop or get too long. */
function checkDependents(w: Workspace, id: string, candidate: RouteServer, all: RouteServer[]): void {
  const next = [...all.filter(s => s.id !== id), candidate]
  for (const s of w.d.servers) {
    if (s.id === id || access(s.networkAccess).mode !== 'bastion') continue
    try {
      chain(s, next)
    } catch (e) {
      if (LENGTH_ERRORS.includes((e as Error).message)) throw e
    }
  }
}

async function validateServer(w: Workspace, draft: Record<string, unknown>): Promise<NetworkAccess> {
  const existing = w.local(draft.id || draft.copyFrom)
  const networkAccess = access(draft.networkAccess === undefined ? existing?.networkAccess : draft.networkAccess)
  const port = draft.port == null || draft.port === '' ? 22 : +String(draft.port)
  const candidate = { ...existing, ...draft, id: draft.id, port, networkAccess } as RouteServer
  const all = [...w.d.servers, ...w.cloudServers, ...w.vaultPins()] as RouteServer[]
  if (networkAccess.mode === 'bastion') {
    await authorizeRoutes()
    validate(candidate, all)
  }
  if (draft.id && networkAccess.mode !== 'direct') checkDependents(w, String(draft.id), candidate, all)
  return networkAccess
}

/** the server typed in the form, as a connection test opens it */
function testDraft(w: Workspace, drafts: Drafts, input: Record<string, unknown>): Draft {
  const existing = input.id ? w.local(input.id) || w.shared(input.id) : undefined
  const same = existing && sameEndpoint(existing, input)
  if (input.key) w.d.readPrivateKey(String(input.key))
  const draft = {
    ...(same ? existing : {}),
    ...{ authMode: input.authMode, key: input.key, id: (input.id as string) || crypto.randomUUID() },
    name: String(input.name || input.host || '').slice(0, 120),
    ...{ host: input.host, port: +String(input.port), user: input.user, teamId: input.teamId || undefined },
    networkAccess: access(input.networkAccess),
    testPassword: typeof input.pass === 'string' ? input.pass : undefined,
  } as Draft
  drafts.add(draft)
  return draft
}

function registerChannels(w: Workspace, routes: Routes, drafts: Drafts): void {
  const on = w.d.accountIPC
  on('bastions:forget-trust', async (id: string, confirmation: unknown) => {
    const target = w.local(id) || w.shared(id)
    if (!target) throw new Error('access_denied')
    await routes.forgetTrust(target as RouteServer, confirmation)
  })
  on('bastions:respond', (id: string, value: unknown) => routes.respond(id, value))
  on('bastions:cancel-server', (serverId: string) => routes.cancelPending(serverId))
  on('bastions:cancel', (id: string) => routes.cancel(id))
  on('bastions:test', (input: Record<string, unknown>, attemptId?: string) =>
    routes.open(testDraft(w, drafts, input), { test: true, attemptId }),
  )
}

export function createRouteService(w: Workspace): RouteService {
  const drafts: Drafts = new WeakSet()
  const routes = routesFor(w, drafts)
  w.d.host.onQuit(() => routes.closeAll())
  registerChannels(w, routes, drafts)
  return {
    routes,
    validateServer: draft => validateServer(w, draft),
    beforeDeleteServer(id) {
      if (w.d.servers.some(s => bastionOf(s.networkAccess) === id)) throw new Error('bastion.in_use')
      routes.closeDependency(id)
    },
  }
}
