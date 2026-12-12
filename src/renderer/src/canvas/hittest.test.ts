import { describe, expect, it } from 'vitest'
import type { Rect } from '../model/types'
import { RESIZE_HANDLES, connectPoint, handlePoint, resizeRect } from './hittest'

const base: Rect = { x: 100, y: 50, width: 200, height: 100 }

describe('handlePoint', () => {
  it('puts all eight handles on the border', () => {
    for (const handle of RESIZE_HANDLES) {
      const p = handlePoint(base, handle)
      const onEdge =
        p.x === base.x || p.x === base.x + base.width || p.y === base.y || p.y === base.y + base.height
      expect(onEdge).toBe(true)
    }
  })
})

describe('connectPoint', () => {
  it('sits on the right edge without a gap', () => {
    expect(connectPoint(base)).toEqual({ x: 300, y: 100 })
  })

  // Regression: without a gap the connect handle covered the resize handle on
  // the east edge -- whoever wanted to connect ended up resizing.
  it('is outside the hit radius of the east handle when offset', () => {
    const hitRadius = 6
    const gap = 13
    const link = connectPoint(base, gap)
    const size = handlePoint(base, 'e')
    expect(Math.hypot(link.x - size.x, link.y - size.y)).toBeGreaterThan(hitRadius * 2)
  })

  it('stays at the height of the centre', () => {
    expect(connectPoint(base, 13).y).toBe(handlePoint(base, 'e').y)
  })
})

describe('resizeRect', () => {
  it('drags the right edge outwards', () => {
    expect(resizeRect(base, 'e', 50, 0)).toEqual({ x: 100, y: 50, width: 250, height: 100 })
  })

  it('moves the origin when dragging the left edge', () => {
    expect(resizeRect(base, 'w', 50, 0)).toEqual({ x: 150, y: 50, width: 150, height: 100 })
  })

  it('acts on both axes at a corner', () => {
    expect(resizeRect(base, 'se', 20, 30)).toEqual({ x: 100, y: 50, width: 220, height: 130 })
  })

  it('does not go below the minimum size and does not flip', () => {
    const r = resizeRect(base, 'e', -1000, 0, 24)
    expect(r.width).toBe(24)
    expect(r.x).toBe(100)
  })

  it('keeps the opposite edge fixed, even at the limit', () => {
    const r = resizeRect(base, 'w', 1000, 0, 24)
    expect(r.width).toBe(24)
    expect(r.x + r.width).toBe(base.x + base.width)
  })
})
