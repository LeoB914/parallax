import { describe, expect, it } from 'vitest'
import {
  boundsOf,
  containsPoint,
  distanceToPolyline,
  labelPoint,
  distanceToSegment,
  intersects,
  rectFromPoints,
  routeOrthogonal,
  shortenEnd,
  toPath
} from './geometry'
import type { Point, Rect } from './types'

const task = (x: number, y: number): Rect => ({ x, y, width: 100, height: 80 })

/** Every segment of an orthogonal route is horizontal or vertical. */
function allSegmentsAxisAligned(points: readonly Point[]): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const straight = Math.abs(a.x - b.x) < 1e-9 || Math.abs(a.y - b.y) < 1e-9
    if (!straight) return false
  }
  return true
}

function onBorder(r: Rect, p: Point): boolean {
  const e = 1e-9
  const withinX = p.x >= r.x - e && p.x <= r.x + r.width + e
  const withinY = p.y >= r.y - e && p.y <= r.y + r.height + e
  const onVertical = (Math.abs(p.x - r.x) < e || Math.abs(p.x - (r.x + r.width)) < e) && withinY
  const onHorizontal = (Math.abs(p.y - r.y) < e || Math.abs(p.y - (r.y + r.height)) < e) && withinX
  return onVertical || onHorizontal
}

describe('routeOrthogonal', () => {
  // Go through all relative positions systematically instead of guessing single cases.
  const positions: { name: string; s: Rect; t: Rect }[] = [
    { name: 'right, same height', s: task(0, 0), t: task(300, 0) },
    { name: 'left, same height', s: task(300, 0), t: task(0, 0) },
    { name: 'below, same column', s: task(0, 0), t: task(0, 300) },
    { name: 'above, same column', s: task(0, 300), t: task(0, 0) },
    { name: 'right and offset', s: task(0, 0), t: task(300, 200) },
    { name: 'left and offset', s: task(300, 200), t: task(0, 0) },
    { name: 'below and slightly offset', s: task(0, 0), t: task(40, 300) },
    { name: 'overlapping diagonally', s: task(0, 0), t: task(60, 40) },
    { name: 'just to the right', s: task(0, 0), t: task(101, 0) }
  ]

  for (const { name, s, t } of positions) {
    it(`${name}: all segments orthogonal, ends on the border`, () => {
      const pts = routeOrthogonal(s, t)
      expect(pts.length).toBeGreaterThanOrEqual(2)
      expect(allSegmentsAxisAligned(pts)).toBe(true)
      expect(onBorder(s, pts[0]!)).toBe(true)
      expect(onBorder(t, pts.at(-1)!)).toBe(true)
    })
  }

  it('produces the shortest straight line for adjacent elements', () => {
    expect(routeOrthogonal(task(0, 0), task(300, 0))).toEqual([
      { x: 100, y: 40 },
      { x: 300, y: 40 }
    ])
  })

  it('bends exactly halfway when offset', () => {
    const pts = routeOrthogonal(task(0, 0), task(300, 200))
    expect(pts).toHaveLength(4)
    expect(pts[1]!.x).toBe(200)
    expect(pts[2]!.x).toBe(200)
  })

  // Regression: an earlier version ran straight lines through the middle of
  // the overlap. While dragging, the edge jumped as soon as the overlap ended
  // -- a visible jolt in the middle of the movement.
  it('always docks at its own centre, even when overlapping', () => {
    for (let dy = 0; dy <= 200; dy += 5) {
      const source = task(0, dy)
      const pts = routeOrthogonal(source, task(300, 0))
      expect(pts[0]!.y).toBeCloseTo(source.y + source.height / 2, 9)
      expect(pts.at(-1)!.y).toBeCloseTo(40, 9)
    }
  })

  it('changes continuously while dragging, without jumps', () => {
    const gap = (a: Point[], b: Point[]) =>
      Math.max(Math.abs(a[0]!.x - b[0]!.x), Math.abs(a[0]!.y - b[0]!.y))

    let before = routeOrthogonal(task(0, 0), task(300, 0))
    for (let dy = 1; dy <= 200; dy++) {
      const now = routeOrthogonal(task(0, dy), task(300, 0))
      // The docking point may move by at most one pixel per pixel of movement --
      // a jump in shape would show up here immediately.
      expect(gap(before, now)).toBeLessThanOrEqual(1.0001)
      before = now
    }
  })

  it('follows the reading direction of the notation when both axes are separated', () => {
    // The same position: read horizontally the edge leaves from the side, read
    // vertically from the bottom. Without this distinction an EPC looks wrong.
    const source = task(0, 0)
    const target = task(300, 200)
    const across = routeOrthogonal(source, target, 'horizontal')
    const vertical = routeOrthogonal(source, target, 'vertical')

    expect(across[0]!.x).toBe(source.x + source.width)
    expect(across[0]!.y).toBe(source.y + source.height / 2)

    expect(vertical[0]!.y).toBe(source.y + source.height)
    expect(vertical[0]!.x).toBe(source.x + source.width / 2)

    expect(allSegmentsAxisAligned(vertical)).toBe(true)
    expect(onBorder(target, vertical.at(-1)!)).toBe(true)
  })

  it('routes sideways even with a vertical reading direction when only separated there', () => {
    // Side by side at the same height: vertical would not work at all.
    const pts = routeOrthogonal(task(0, 0), task(300, 0), 'vertical')
    expect(pts).toHaveLength(2)
    expect(pts[0]!.x).toBe(100)
  })

  it('collapses to a straight segment when both centres line up', () => {
    expect(routeOrthogonal(task(0, 0), task(300, 0))).toHaveLength(2)
    expect(routeOrthogonal(task(0, 0), task(0, 300))).toHaveLength(2)
  })
})

describe('shortenEnd', () => {
  it('pulls the end point back by the arrow inset', () => {
    expect(shortenEnd([{ x: 0, y: 0 }, { x: 100, y: 0 }], 10)).toEqual([{ x: 0, y: 0 }, { x: 90, y: 0 }])
  })

  it('leaves too short segments untouched', () => {
    const pts = [{ x: 0, y: 0 }, { x: 5, y: 0 }]
    expect(shortenEnd(pts, 10)).toEqual(pts)
  })
})

describe('hit testing', () => {
  it('detects points inside the rectangle and on its border', () => {
    expect(containsPoint(task(0, 0), { x: 50, y: 40 })).toBe(true)
    expect(containsPoint(task(0, 0), { x: 100, y: 80 })).toBe(true)
    expect(containsPoint(task(0, 0), { x: 101, y: 40 })).toBe(false)
  })

  it('detects intersections', () => {
    expect(intersects(task(0, 0), task(50, 50))).toBe(true)
    expect(intersects(task(0, 0), task(200, 0))).toBe(false)
  })
})

describe('selection marquee', () => {
  it('works in every drag direction', () => {
    const expected = { x: 10, y: 20, width: 90, height: 80 }
    expect(rectFromPoints({ x: 100, y: 100 }, { x: 10, y: 20 })).toEqual(expected)
    expect(rectFromPoints({ x: 10, y: 20 }, { x: 100, y: 100 })).toEqual(expected)
  })
})

describe('boundsOf', () => {
  it('encloses all rectangles', () => {
    expect(boundsOf([task(0, 0), task(200, 100)])).toEqual({ x: 0, y: 0, width: 300, height: 180 })
  })

  it('returns null without input', () => {
    expect(boundsOf([])).toBeNull()
  })
})

describe('toPath', () => {
  it('produces an SVG path', () => {
    expect(toPath([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe('M0 0 L10 0')
  })
})

describe('distance to edges', () => {
  it('measures perpendicular to the segment', () => {
    expect(distanceToSegment({ x: 50, y: 10 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(10)
  })

  it('measures to the nearest end point beyond the ends', () => {
    expect(distanceToSegment({ x: 130, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(30)
  })

  it('uses the nearest segment of a polyline', () => {
    const move = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]
    expect(distanceToPolyline({ x: 104, y: 50 }, move)).toBe(4)
    expect(distanceToPolyline({ x: 50, y: -3 }, move)).toBe(3)
  })

  it('returns infinity for an empty polyline', () => {
    expect(distanceToPolyline({ x: 0, y: 0 }, [])).toBe(Infinity)
  })
})

describe('label position', () => {
  it('is in the middle of a straight edge', () => {
    // The middle point of a two-point edge is its end -- a label there would
    // sit on the arrowhead and cover it.
    const straight = [
      { x: 0, y: 0 },
      { x: 100, y: 0 }
    ]
    expect(labelPoint(straight, 'middle')).toEqual({ x: 50, y: 0 })
  })

  it('measures by arc length, not by points', () => {
    const bend = [
      { x: 0, y: 0 },
      { x: 90, y: 0 },
      { x: 100, y: 0 }
    ]
    expect(labelPoint(bend, 'middle')).toEqual({ x: 50, y: 0 })
  })

  it('puts the ends close to source and target', () => {
    const straight = [
      { x: 0, y: 0 },
      { x: 100, y: 0 }
    ]
    expect(labelPoint(straight, 'source').x).toBeLessThan(30)
    expect(labelPoint(straight, 'target').x).toBeGreaterThan(70)
  })

  it('copes with degenerate polylines', () => {
    expect(labelPoint([], 'middle')).toEqual({ x: 0, y: 0 })
    expect(labelPoint([{ x: 5, y: 7 }], 'middle')).toEqual({ x: 5, y: 7 })
    expect(labelPoint([{ x: 5, y: 7 }, { x: 5, y: 7 }], 'middle')).toEqual({ x: 5, y: 7 })
  })
})
