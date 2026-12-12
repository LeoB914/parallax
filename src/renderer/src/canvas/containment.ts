import { containsPoint } from '../model/geometry'
import type { ModelDocument, ModelNode, NodeId, Point, Rect } from '../model/types'

/**
 * Containment and attachment.
 *
 * BPMN has two spatial relations that have nothing to do with each other:
 * an element lies *in* a pool or subprocess (containment), and a boundary
 * event hangs *on* an activity (attachment). Both are derived here from the
 * position on the canvas -- the user should be able to simply drag an
 * element in instead of setting relations in a menu.
 */

export interface ContainmentOptions {
  isContainer: (node: ModelNode) => boolean
  rectOf: (id: NodeId) => Rect
  /** These nodes are not candidates -- e.g. the ones being dragged. */
  exclude?: ReadonlySet<NodeId>
}

/**
 * The innermost container under a point.
 *
 * Evaluated top to bottom in drawing order; with nesting the deepest
 * container wins, so a lane in a pool takes precedence over the pool itself.
 */
export function containerAt(
  doc: ModelDocument,
  point: Point,
  options: ContainmentOptions
): NodeId | null {
  let best: { id: NodeId; depth: number } | null = null

  for (const id of doc.nodeOrder) {
    if (options.exclude?.has(id)) continue
    const node = doc.nodes[id]
    if (!node || !options.isContainer(node)) continue
    if (!containsPoint(options.rectOf(id), point)) continue
    const depth = depthOf(doc, id)
    if (!best || depth >= best.depth) best = { id, depth }
  }

  return best?.id ?? null
}

function depthOf(doc: ModelDocument, id: NodeId): number {
  let depth = 0
  let cursor = doc.nodes[id]?.parent ?? null
  const seen = new Set<NodeId>()
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    depth += 1
    cursor = doc.nodes[cursor]?.parent ?? null
  }
  return depth
}

/** The topmost element under a point that `childType` can attach to. */
export function attachHostAt(
  doc: ModelDocument,
  point: Point,
  childType: string,
  options: { canAttach: (host: ModelNode, childType: string) => boolean; rectOf: (id: NodeId) => Rect }
): NodeId | null {
  for (let i = doc.nodeOrder.length - 1; i >= 0; i--) {
    const id = doc.nodeOrder[i]!
    const node = doc.nodes[id]
    if (!node || !options.canAttach(node, childType)) continue
    if (containsPoint(options.rectOf(id), point)) return id
  }
  return null
}

/**
 * Pushes an attached element onto the border of its host.
 *
 * A boundary event sits centred on the edge, not next to it and not inside
 * -- the specification draws it half inside and half outside.
 */
export function snapToBorder(host: Rect, size: { width: number; height: number }, point: Point): Point {
  const left = Math.abs(point.x - host.x)
  const right = Math.abs(point.x - (host.x + host.width))
  const upper = Math.abs(point.y - host.y)
  const bottom = Math.abs(point.y - (host.y + host.height))
  const next = Math.min(left, right, upper, bottom)

  // Slide along the chosen edge but stay within its length.
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

  if (next === left) {
    return { x: host.x - size.width / 2, y: clamp(point.y, host.y, host.y + host.height) - size.height / 2 }
  }
  if (next === right) {
    return {
      x: host.x + host.width - size.width / 2,
      y: clamp(point.y, host.y, host.y + host.height) - size.height / 2
    }
  }
  if (next === upper) {
    return { x: clamp(point.x, host.x, host.x + host.width) - size.width / 2, y: host.y - size.height / 2 }
  }
  return {
    x: clamp(point.x, host.x, host.x + host.width) - size.width / 2,
    y: host.y + host.height - size.height / 2
  }
}

/** Roots of a selection: everything whose parent is not selected as well. */
export function selectionRoots(doc: ModelDocument, ids: readonly NodeId[]): NodeId[] {
  const inSelection = new Set(ids)
  return ids.filter((id) => {
    const parent = doc.nodes[id]?.parent
    return !parent || !inSelection.has(parent)
  })
}
