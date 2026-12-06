// Resize handles: dragging one changes a size within bounds; sizes are remembered on this computer.

export interface ResizeOptions {
  axis?: 'x' | 'y'
  /** -1 when dragging to the left (or up) makes it bigger */
  dir?: 1 | -1
  min: number
  max: number | (() => number)
  get(): number
  set(size: number): void
  done?(): void
}

/** Starts a resize from the mousedown on a handle. */
export function startResize(event: MouseEvent, options: ResizeOptions): void {
  const { axis = 'x', dir = 1 } = options
  event.preventDefault()
  const position = (e: MouseEvent) => (axis === 'x' ? e.clientX : e.clientY)
  const start = position(event)
  const initial = options.get()
  document.body.classList.add('resizing', 'resizing-' + axis)
  const move = (e: MouseEvent) => {
    const max = typeof options.max === 'function' ? options.max() : options.max
    options.set(Math.max(options.min, Math.min(max, initial + dir * (position(e) - start))))
  }
  const stop = () => {
    removeEventListener('mousemove', move)
    removeEventListener('mouseup', stop)
    document.body.classList.remove('resizing', 'resizing-' + axis)
    options.done?.()
  }
  addEventListener('mousemove', move)
  addEventListener('mouseup', stop)
}

const KEY_PREFIX = 'cyberdog.'

export const loadSize = (key: string, fallback: number): number =>
  Number(localStorage.getItem(KEY_PREFIX + key)) || fallback

export const saveSize = (key: string, size: number): void => localStorage.setItem(KEY_PREFIX + key, String(size))

/** Sets a size CSS variable of the page (--sbw: sidebar, --rpw: right panel, --epw: editor panel). */
export const setSizeVariable = (name: string, size: number): void =>
  document.documentElement.style.setProperty('--' + name, size + 'px')
