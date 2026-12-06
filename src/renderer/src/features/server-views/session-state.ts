// State a feature keeps for each server tab (the history of the health checks, the filter of a list…): created on
// first use, reactive, and gone with the tab.
import { reactive } from 'vue'
import type { ServerSession } from '../server-tab/server-session'

export function perSession<T extends object>(create: (session: ServerSession) => T): (session: ServerSession) => T {
  const states = new WeakMap<ServerSession, T>()
  return session => {
    let state = states.get(session)
    if (!state) {
      state = reactive(create(session)) as T
      states.set(session, state)
    }
    return state
  }
}
