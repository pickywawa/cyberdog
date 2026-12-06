// The window's bounds at launch: the saved ones, moved onto a display that is still there (after unplugging a monitor).

export interface Area {
  x: number
  y: number
  width: number
  height: number
}

export type Bounds = Area | Pick<Area, 'width' | 'height'>

const MIN_WIDTH = 1040
const MIN_HEIGHT = 560

function validBounds(bounds: Partial<Area> | undefined): bounds is Area {
  if (!bounds || !(['x', 'y', 'width', 'height'] as const).every(key => Number.isFinite(bounds[key]))) return false
  return (bounds.width as number) > 0 && (bounds.height as number) > 0
}

const overlaps = (b: Area, a: Area): boolean =>
  b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y

/** start within [low, high - size] */
const clamp = (start: number, low: number, size: number, high: number): number =>
  Math.round(Math.max(low, Math.min(start, high - size)))

/** the saved bounds on the display they overlap (else the first one), shrunk to fit it */
export function restoreWindow(
  state: { bounds?: Partial<Area> } | null | undefined,
  displays: ReadonlyArray<{ workArea: Area }>,
): Bounds {
  const primary = (displays[0] as { workArea: Area }).workArea
  const bounds = state?.bounds
  if (!validBounds(bounds)) return { width: Math.min(1280, primary.width), height: Math.min(800, primary.height) }
  const area = displays.find(({ workArea }) => overlaps(bounds, workArea))?.workArea ?? primary
  const width = Math.min(area.width, Math.max(MIN_WIDTH, Math.round(bounds.width)))
  const height = Math.min(area.height, Math.max(MIN_HEIGHT, Math.round(bounds.height)))
  return {
    width,
    height,
    x: clamp(bounds.x, area.x, width, area.x + area.width),
    y: clamp(bounds.y, area.y, height, area.y + area.height),
  }
}
