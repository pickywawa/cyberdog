// The rows of a folder worth rendering, and the scroll that shows one of them (issue #10).
import { describe, expect, it } from 'vitest'
import { ROW_HEIGHT, rowWindow, scrollToRow } from '../../../src/renderer/src/features/explorer/row-window'

const height = 10 * ROW_HEIGHT

describe('rowWindow', () => {
  it('renders every row of a short list', () => {
    expect(rowWindow({ top: 0, height }, 12)).toEqual({ start: 0, end: 12 })
    expect(rowWindow({ top: 0, height }, 0)).toEqual({ start: 0, end: 0 })
  })

  it('renders the rows in view and some around them, however long the list is', () => {
    const { start, end } = rowWindow({ top: 7000 * ROW_HEIGHT + 5, height }, 15000)
    expect(start).toBeLessThan(7000)
    expect(end).toBeGreaterThan(7011)
    expect(end - start).toBeLessThan(60)
  })

  it('reaches both ends of the list', () => {
    expect(rowWindow({ top: -ROW_HEIGHT, height }, 15000).start).toBe(0)
    expect(rowWindow({ top: 14990 * ROW_HEIGHT, height }, 15000).end).toBe(15000)
  })

  it('shows the last rows of a list that became shorter than the scroll', () => {
    const { start, end } = rowWindow({ top: 14000 * ROW_HEIGHT, height }, 100)
    expect(end).toBe(100)
    expect(start).toBeLessThan(90)
  })
})

describe('scrollToRow', () => {
  const view = { top: 100 * ROW_HEIGHT, height }

  it('does not move for a row in view', () => {
    expect(scrollToRow(view, 100, 'nearest')).toBe(0)
    expect(scrollToRow(view, 109, 'nearest')).toBe(0)
  })

  it('moves to the nearest edge, or centres the row', () => {
    expect(scrollToRow(view, 99, 'nearest')).toBe(-ROW_HEIGHT)
    expect(scrollToRow(view, 110, 'nearest')).toBe(ROW_HEIGHT)
    expect(scrollToRow({ top: 0, height: 11 * ROW_HEIGHT }, 50, 'center')).toBe(45 * ROW_HEIGHT)
  })
})
