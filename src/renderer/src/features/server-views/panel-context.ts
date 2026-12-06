// What the frame of a panel gives to the panel inside it (its name, closing it), and the polling of a panel: only the
// panel of the tab shown refreshes itself, and it stops once closed.
import { inject, onBeforeUnmount, watch, type InjectionKey } from 'vue'

export interface PanelContext {
  title: string
  close(): void
}

export const PANEL_CONTEXT: InjectionKey<PanelContext> = Symbol('panel')

export function usePanel(): PanelContext {
  return inject(PANEL_CONTEXT, { title: '', close: () => undefined })
}

/** runs `refresh` now and then every `every` ms while `active()` (the next run waits for the previous one) */
export function usePoll(active: () => boolean, every: number, refresh: () => Promise<unknown>): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let run = 0
  const stop = (): void => {
    clearTimeout(timer)
    run++
  }
  const loop = async (current: number): Promise<void> => {
    await refresh()
    if (current === run) timer = setTimeout(() => void loop(current), every)
  }
  watch(
    active,
    on => {
      stop()
      if (on) void loop(run)
    },
    { immediate: true },
  )
  onBeforeUnmount(stop)
}
