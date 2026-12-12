import { containsPoint, distanceToPolyline } from '../model/geometry'
import type { ElementId, ModelDocument, NodeId, Point, Rect } from '../model/types'

/**
 * Hit testing purely by geometry, not by DOM event targets.
 *
 * That has three advantages: the order of the checks is explicitly defined
 * (handles before nodes before edges), it works independently of SVG quirks
 * with fills, and it can be tested without a window.
 */

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export const RESIZE_HANDLES: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

/** Centre of a handle on the border of a rectangle. */
export function handlePoint(r: Rect, handle: ResizeHandle): Point {
  const midX = r.x + r.width / 2
  const midY = r.y + r.height / 2
  const right = r.x + r.width
  const bottom = r.y + r.height
  switch (handle) {
    case 'nw': return { x: r.x, y: r.y }
    case 'n': return { x: midX, y: r.y }
    case 'ne': return { x: right, y: r.y }
    case 'e': return { x: right, y: midY }
    case 'se': return { x: right, y: bottom }
    case 's': return { x: midX, y: bottom }
    case 'sw': return { x: r.x, y: bottom }
    case 'w': return { x: r.x, y: midY }
  }
}

/**
 * Grab point for connecting: to the right of the element.
 *
 * The gap is not cosmetic. Without it the handle sits exactly on the resize
 * handle of the right edge -- and whoever wants to draw a connection changes
 * the size instead.
 */
export function connectPoint(r: Rect, offset = 0): Point {
  return { x: r.x + r.width + offset, y: r.y + r.height / 2 }
}

function near(p: Point, target: Point, radius: number): boolean {
  return Math.abs(p.x - target.x) <= radius && Math.abs(p.y - target.y) <= radius
}

/** Applies a new rectangle resulting from dragging a handle. */
export function resizeRect(start: Rect, handle: ResizeHandle, dx: number, dy: number, min = 24): Rect {
  let { x, y, width, height } = start
  if (handle.includes('w')) {
    const nextWidth = Math.max(min, width - dx)
    x += width - nextWidth
    width = nextWidth
  }
  if (handle.includes('e')) width = Math.max(min, width + dx)
  if (handle.includes('n')) {
    const nextHeight = Math.max(min, height - dy)
    y += height - nextHeight
    height = nextHeight
  }
  if (handle.includes('s')) height = Math.max(min, height + dy)
  return { x, y, width, height }
}

export type Hit =
  | { kind: 'resize'; id: NodeId; handle: ResizeHandle }
  | { kind: 'connect'; id: NodeId }
  | { kind: 'node'; id: NodeId }
  | { kind: 'edge'; id: ElementId }
  | { kind: 'empty' }

export interface HitOptions {
  /** Visible rectangle of a node -- differs while dragging. */
  rectOf: (id: NodeId) => Rect
  /** Route of an edge in world coordinates. */
  routeOf: (id: ElementId) => readonly Point[]
  /** Node whose handles are currently shown. */
  handlesOn: NodeId | null
  resizableHandles: readonly ResizeHandle[]
  /** Node whose connect handle is visible. */
  connectOn: NodeId | null
  /** Gap of the connect handle to the right edge, in world coordinates. */
  connectOffset: number
  /** Hit radii in world coordinates (screen radius divided by zoom). */
  handleRadius: number
  edgeTolerance: number
}

/**
 * Determines what lies under a point.
 * Order: handles beat nodes, nodes beat edges.
 */
export function hitTest(doc: ModelDocument, point: Point, options: HitOptions): Hit {
  // Connect before resize: connecting is the more frequent action, and the two
  // handles lie close together.
  if (options.connectOn) {
    const rect = options.rectOf(options.connectOn)
    if (near(point, connectPoint(rect, options.connectOffset), options.handleRadius)) {
      return { kind: 'connect', id: options.connectOn }
    }
  }

  if (options.handlesOn) {
    const rect = options.rectOf(options.handlesOn)
    for (const handle of options.resizableHandles) {
      if (near(point, handlePoint(rect, handle), options.handleRadius)) {
        return { kind: 'resize', id: options.handlesOn, handle }
      }
    }
  }

  // Top to bottom: what was drawn last lies on top.
  for (let i = doc.nodeOrder.length - 1; i >= 0; i--) {
    const id = doc.nodeOrder[i]!
    if (containsPoint(options.rectOf(id), point)) return { kind: 'node', id }
  }

  for (let i = doc.edgeOrder.length - 1; i >= 0; i--) {
    const id = doc.edgeOrder[i]!
    if (distanceToPolyline(point, options.routeOf(id)) <= options.edgeTolerance) {
      return { kind: 'edge', id }
    }
  }

  return { kind: 'empty' }
}
