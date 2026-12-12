import type { Command } from './commands'
import { nextId } from './ids'
import type { Attrs, ModelDocument, ModelEdge, ModelNode, NodeId, Point } from './types'

/**
 * Builders: translate an intention of the user ("delete this element") into
 * a sequence of small, exactly reversible commands.
 *
 * This is where the domain logic lives that the commands themselves
 * deliberately do not know -- such as a boundary event disappearing with its
 * activity.
 *
 * Coordinates are absolute throughout, not relative to the parent. That
 * matches BPMN diagram interchange and keeps hit testing and edge routing
 * simple; in return, moves have to take contained elements along explicitly
 * -- which is exactly what `moveNodes` below does.
 */

/** All nodes that have to come along: children and attached boundary events, recursively. */
export function expandDependents(doc: ModelDocument, ids: readonly NodeId[]): NodeId[] {
  const result = new Set<NodeId>()
  const stack = [...ids]
  while (stack.length > 0) {
    const id = stack.pop()!
    if (result.has(id) || !doc.nodes[id]) continue
    result.add(id)
    for (const node of Object.values(doc.nodes)) {
      if (node.parent === id || node.attachedTo === id) stack.push(node.id)
    }
  }
  return [...result]
}

/** Depth in the containment tree. For deleting from the inside out. */
function depth(doc: ModelDocument, id: NodeId): number {
  let d = 0
  let cursor = doc.nodes[id]?.parent ?? null
  const seen = new Set<NodeId>()
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    d += 1
    cursor = doc.nodes[cursor]?.parent ?? null
  }
  return d
}

/**
 * Deletes elements along with everything that would be meaningless without
 * them: child elements, attached boundary events and every touching edge.
 */
export function deleteElements(doc: ModelDocument, ids: readonly string[]): Command {
  const nodeIds = expandDependents(
    doc,
    ids.filter((id) => doc.nodes[id])
  )
  const nodeSet = new Set(nodeIds)

  const edgeIds = new Set(ids.filter((id) => doc.edges[id]))
  for (const edge of Object.values(doc.edges)) {
    if (nodeSet.has(edge.source) || nodeSet.has(edge.target)) edgeIds.add(edge.id)
  }

  // Edges first -- a node with a dangling edge cannot be deleted.
  // Then the nodes from the inside out, so that undoing restores the parents
  // before their children.
  const commands: Command[] = [
    ...[...edgeIds].map((id): Command => ({ kind: 'deleteEdge', id })),
    ...nodeIds
      .sort((a, b) => depth(doc, b) - depth(doc, a))
      .map((id): Command => ({ kind: 'deleteNode', id }))
  ]

  return { kind: 'batch', commands }
}

/**
 * Moves a selection. Child elements and boundary events come along but are
 * never moved twice.
 */
export function moveNodes(doc: ModelDocument, ids: readonly NodeId[], dx: number, dy: number): Command {
  return { kind: 'moveNodes', ids: expandDependents(doc, ids), dx, dy }
}

export interface NewNodeSpec {
  type: string
  x: number
  y: number
  width: number
  height: number
  parent?: NodeId | null
  attachedTo?: NodeId | null
  attrs?: Attrs
}

export function makeNode(spec: NewNodeSpec): ModelNode {
  return {
    id: nextId('n'),
    type: spec.type,
    x: spec.x,
    y: spec.y,
    width: spec.width,
    height: spec.height,
    parent: spec.parent ?? null,
    attachedTo: spec.attachedTo ?? null,
    attrs: spec.attrs ?? {}
  }
}

export function makeEdge(
  type: string,
  source: NodeId,
  target: NodeId,
  waypoints: readonly Point[] = [],
  attrs: Attrs = {}
): ModelEdge {
  return { id: nextId('e'), type, source, target, waypoints, attrs }
}
