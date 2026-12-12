import type { Point, Rect } from './types'

/**
 * Canvas geometry: hits, selection rectangles and the orthogonal edge routing
 * used by all five notations.
 *
 * Pure and without knowledge of React or SVG -- so fully testable.
 */

export function center(r: Rect): Point {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
}

export function containsPoint(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height
}

export function intersects(a: Rect, b: Rect): boolean {
  return !(a.x + a.width < b.x || b.x + b.width < a.x || a.y + a.height < b.y || b.y + b.height < a.y)
}

/** Spans a selection rectangle from any two corner points. */
export function rectFromPoints(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y)
  }
}

/** Bounding rectangle of several rectangles. Empty -> null. */
export function boundsOf(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const r of rects) {
    minX = Math.min(minX, r.x)
    minY = Math.min(minY, r.y)
    maxX = Math.max(maxX, r.x + r.width)
    maxY = Math.max(maxY, r.y + r.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value))
}

/**
 * Removes duplicate and redundant points.
 *
 * This way a Z shape whose bend lies on a line collapses into a straight
 * segment by itself -- the reason the routing below needs no special cases.
 */
function simplify(points: readonly Point[]): Point[] {
  const out: Point[] = []
  for (const p of points) {
    const last = out.at(-1)
    if (last && Math.abs(last.x - p.x) < EPS && Math.abs(last.y - p.y) < EPS) continue
    out.push(p)
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1]!
    const b = out[i]!
    const c = out[i + 1]!
    const inLine =
      (Math.abs(a.x - b.x) < EPS && Math.abs(b.x - c.x) < EPS) ||
      (Math.abs(a.y - b.y) < EPS && Math.abs(b.y - c.y) < EPS)
    if (inLine) out.splice(i, 1)
  }
  return out
}

const EPS = 1e-9

/**
 * Routes an edge orthogonally from rectangle to rectangle.
 *
 * Continuity is what matters: while an element is dragged, the edge must not
 * change shape abruptly. That is why it always docks at the *own* centre of
 * both rectangles and bends halfway. If both centres lie on one line, the
 * bend disappears and a straight segment remains -- so the most common case
 * arises by itself instead of being treated as a special case.
 *
 * An earlier version ran straight lines through the middle of the overlap.
 * That looked better at rest but visibly jumped while dragging as soon as
 * the overlap ended.
 *
 * `prefer` gives the usual reading direction of the notation. If the
 * rectangles are separated on both axes, it decides which axis wins: BPMN is
 * read horizontally, an EPC vertically -- the same position should be routed
 * in both cases the way one would draw it by hand.
 *
 * Routing around other elements is not included yet.
 */
export function routeOrthogonal(
  source: Rect,
  target: Rect,
  prefer: 'horizontal' | 'vertical' = 'horizontal'
): Point[] {
  const sc = center(source)
  const tc = center(target)

  const sepX = target.x >= source.x + source.width || target.x + target.width <= source.x
  const sepY = target.y >= source.y + source.height || target.y + target.height <= source.y

  const horizontalFirst = prefer === 'horizontal'

  // Separated vertically and vertical preferred: leave from the bottom.
  if (!horizontalFirst && sepY) {
    const downwards = tc.y > sc.y
    const y1 = downwards ? source.y + source.height : source.y
    const y2 = downwards ? target.y : target.y + target.height
    const mid = (y1 + y2) / 2
    return simplify([
      { x: sc.x, y: y1 },
      { x: sc.x, y: mid },
      { x: tc.x, y: mid },
      { x: tc.x, y: y2 }
    ])
  }

  // Separated horizontally: leave sideways, bend halfway, enter sideways.
  if (sepX) {
    const rightwards = tc.x > sc.x
    const x1 = rightwards ? source.x + source.width : source.x
    const x2 = rightwards ? target.x : target.x + target.width
    const mid = (x1 + x2) / 2
    return simplify([
      { x: x1, y: sc.y },
      { x: mid, y: sc.y },
      { x: mid, y: tc.y },
      { x: x2, y: tc.y }
    ])
  }

  // Separated vertically: the same, rotated by 90 degrees.
  if (sepY) {
    const downwards = tc.y > sc.y
    const y1 = downwards ? source.y + source.height : source.y
    const y2 = downwards ? target.y : target.y + target.height
    const mid = (y1 + y2) / 2
    return simplify([
      { x: sc.x, y: y1 },
      { x: sc.x, y: mid },
      { x: tc.x, y: mid },
      { x: tc.x, y: y2 }
    ])
  }

  // Overlap on both axes: L shape.
  const downwards = tc.y > sc.y
  return simplify([
    { x: sc.x, y: downwards ? source.y + source.height : source.y },
    { x: sc.x, y: tc.y },
    { x: tc.x > sc.x ? target.x : target.x + target.width, y: tc.y }
  ])
}

/**
 * Shortens the last segment by `amount` so the line end does not draw over
 * the border.
 */
export function shortenEnd(points: readonly Point[], amount: number): Point[] {
  if (points.length < 2 || amount <= 0) return [...points]
  const result = [...points]
  const last = result[result.length - 1]!
  const prev = result[result.length - 2]!
  const dx = last.x - prev.x
  const dy = last.y - prev.y
  const len = Math.hypot(dx, dy)
  if (len <= amount) return result
  result[result.length - 1] = { x: last.x - (dx / len) * amount, y: last.y - (dy / len) * amount }
  return result
}

/** Shortest distance from a point to a segment. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  // Projection of the point onto the segment, clamped to its length.
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1)
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Shortest distance from a point to a polyline. */
export function distanceToPolyline(p: Point, points: readonly Point[]): number {
  if (points.length === 0) return Infinity
  if (points.length === 1) return Math.hypot(p.x - points[0]!.x, p.y - points[0]!.y)
  let best = Infinity
  for (let i = 1; i < points.length; i++) {
    best = Math.min(best, distanceToSegment(p, points[i - 1]!, points[i]!))
  }
  return best
}

/** Point sequence as an SVG path. */
export function toPath(points: readonly Point[]): string {
  if (points.length === 0) return ''
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ')
}

/**
 * Point at a fraction of the total length of a polyline.
 *
 * By arc length, not by vertex: on a straight edge of two points the middle
 * vertex is already the end -- a label there would sit on the arrowhead.
 */
export function pointAlong(route: readonly Point[], share: number): Point {
  if (route.length === 0) return { x: 0, y: 0 }
  if (route.length === 1) return route[0]!
  let total = 0
  for (let i = 1; i < route.length; i++) {
    total += Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.y - route[i - 1]!.y)
  }
  let rest = total * share
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!
    const b = route[i]!
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (rest <= len || i === route.length - 1) {
      const t = len === 0 ? 0 : Math.min(1, rest / len)
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    }
    rest -= len
  }
  return route.at(-1)!
}

/** Where the label of an edge sits. */
export function labelPoint(route: readonly Point[], anchor: 'middle' | 'source' | 'target'): Point {
  return pointAlong(route, anchor === 'source' ? 0.22 : anchor === 'target' ? 0.78 : 0.5)
}
