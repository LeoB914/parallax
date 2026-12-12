import type { Attrs, EdgeId, ElementId, ModelDocument, ModelEdge, ModelNode, NodeId, Point, Rect } from './types'

/**
 * Every change to the model is a named, reversible command.
 *
 * This design serves two purposes:
 *  1. "Undo" falls out of it for free -- there is no second way to change a
 *     model that the history could miss.
 *  2. It is exactly the interface an AI model uses. The AI gets no access to
 *     internal state, only to this list -- and everything it does can be
 *     rolled back.
 *
 * The commands are deliberately small and dumb. Domain rules -- "when an
 * activity is deleted its boundary events have to go too" -- live in the
 * builders in `edits.ts`, not here. That keeps every command exactly
 * reversible.
 */
export type Command =
  | { kind: 'createNode'; node: ModelNode; index?: number }
  | { kind: 'deleteNode'; id: NodeId }
  | { kind: 'createEdge'; edge: ModelEdge; index?: number }
  | { kind: 'deleteEdge'; id: EdgeId }
  | { kind: 'moveNodes'; ids: readonly NodeId[]; dx: number; dy: number }
  | { kind: 'resizeNode'; id: NodeId; rect: Rect }
  | { kind: 'setAttrs'; id: ElementId; attrs: Attrs }
  | { kind: 'setParent'; id: NodeId; parent: NodeId | null }
  | { kind: 'setAttachment'; id: NodeId; attachedTo: NodeId | null }
  | { kind: 'setWaypoints'; id: EdgeId; waypoints: readonly Point[] }
  | { kind: 'reorderNode'; id: NodeId; index: number }
  | { kind: 'setType'; id: ElementId; type: string }
  | { kind: 'setDocumentAttrs'; attrs: Attrs }
  | { kind: 'batch'; commands: readonly Command[] }

export class ModelError extends Error {}

function requireNode(doc: ModelDocument, id: NodeId): ModelNode {
  const node = doc.nodes[id]
  if (!node) throw new ModelError(`Node ${id} does not exist`)
  return node
}

function requireEdge(doc: ModelDocument, id: EdgeId): ModelEdge {
  const edge = doc.edges[id]
  if (!edge) throw new ModelError(`Edge ${id} does not exist`)
  return edge
}

function withoutKey<T>(map: Readonly<Record<string, T>>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = map
  return rest
}

function insertAt<T>(list: readonly T[], item: T, index?: number): T[] {
  const next = [...list]
  next.splice(index ?? next.length, 0, item)
  return next
}

/** Previous values of exactly the keys a setAttrs would touch. */
function previousAttrs(current: Attrs, incoming: Attrs): Attrs {
  const before: Record<string, unknown> = {}
  for (const key of Object.keys(incoming)) before[key] = current[key]
  return before
}

function mergeAttrs(current: Attrs, incoming: Attrs): Attrs {
  const next: Record<string, unknown> = { ...current }
  for (const [key, value] of Object.entries(incoming)) {
    // undefined deletes -- otherwise properties could only be set, never removed.
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

export interface Applied {
  doc: ModelDocument
  /** The command that exactly undoes this change. */
  inverse: Command
}

/**
 * Applies a command and returns its inverse at the same time.
 *
 * Pure: `doc` is never modified, a new document is always created.
 */
export function execute(doc: ModelDocument, command: Command): Applied {
  switch (command.kind) {
    case 'createNode': {
      if (doc.nodes[command.node.id]) {
        throw new ModelError(`Node ${command.node.id} already exists`)
      }
      return {
        doc: {
          ...doc,
          nodes: { ...doc.nodes, [command.node.id]: command.node },
          nodeOrder: insertAt(doc.nodeOrder, command.node.id, command.index)
        },
        inverse: { kind: 'deleteNode', id: command.node.id }
      }
    }

    case 'deleteNode': {
      const node = requireNode(doc, command.id)
      const index = doc.nodeOrder.indexOf(command.id)
      // Deliberately no cascade: that is what the builders are for. Here it would
      // destroy reversibility.
      const dangling = Object.values(doc.edges).filter(
        (e) => e.source === command.id || e.target === command.id
      )
      if (dangling.length > 0) {
        throw new ModelError(
          `Node ${command.id} is still attached to ${dangling.length} edge(s). Remove the edges first.`
        )
      }
      return {
        doc: {
          ...doc,
          nodes: withoutKey(doc.nodes, command.id),
          nodeOrder: doc.nodeOrder.filter((id) => id !== command.id)
        },
        inverse: { kind: 'createNode', node, index }
      }
    }

    case 'createEdge': {
      if (doc.edges[command.edge.id]) {
        throw new ModelError(`Edge ${command.edge.id} already exists`)
      }
      requireNode(doc, command.edge.source)
      requireNode(doc, command.edge.target)
      return {
        doc: {
          ...doc,
          edges: { ...doc.edges, [command.edge.id]: command.edge },
          edgeOrder: insertAt(doc.edgeOrder, command.edge.id, command.index)
        },
        inverse: { kind: 'deleteEdge', id: command.edge.id }
      }
    }

    case 'deleteEdge': {
      const edge = requireEdge(doc, command.id)
      const index = doc.edgeOrder.indexOf(command.id)
      return {
        doc: {
          ...doc,
          edges: withoutKey(doc.edges, command.id),
          edgeOrder: doc.edgeOrder.filter((id) => id !== command.id)
        },
        inverse: { kind: 'createEdge', edge, index }
      }
    }

    case 'moveNodes': {
      const nodes = { ...doc.nodes }
      for (const id of command.ids) {
        const node = requireNode(doc, id)
        nodes[id] = { ...node, x: node.x + command.dx, y: node.y + command.dy }
      }
      return {
        doc: { ...doc, nodes },
        inverse: { kind: 'moveNodes', ids: command.ids, dx: -command.dx, dy: -command.dy }
      }
    }

    case 'resizeNode': {
      const node = requireNode(doc, command.id)
      return {
        doc: { ...doc, nodes: { ...doc.nodes, [command.id]: { ...node, ...command.rect } } },
        inverse: {
          kind: 'resizeNode',
          id: command.id,
          rect: { x: node.x, y: node.y, width: node.width, height: node.height }
        }
      }
    }

    case 'setAttrs': {
      const node = doc.nodes[command.id]
      if (node) {
        return {
          doc: {
            ...doc,
            nodes: { ...doc.nodes, [command.id]: { ...node, attrs: mergeAttrs(node.attrs, command.attrs) } }
          },
          inverse: { kind: 'setAttrs', id: command.id, attrs: previousAttrs(node.attrs, command.attrs) }
        }
      }
      const edge = requireEdge(doc, command.id)
      return {
        doc: {
          ...doc,
          edges: { ...doc.edges, [command.id]: { ...edge, attrs: mergeAttrs(edge.attrs, command.attrs) } }
        },
        inverse: { kind: 'setAttrs', id: command.id, attrs: previousAttrs(edge.attrs, command.attrs) }
      }
    }

    case 'setParent': {
      const node = requireNode(doc, command.id)
      if (command.parent !== null) {
        requireNode(doc, command.parent)
        if (wouldCycle(doc, command.id, command.parent)) {
          throw new ModelError(`${command.id} cannot be moved into one of its own descendants`)
        }
      }
      return {
        doc: { ...doc, nodes: { ...doc.nodes, [command.id]: { ...node, parent: command.parent } } },
        inverse: { kind: 'setParent', id: command.id, parent: node.parent }
      }
    }

    case 'setAttachment': {
      const node = requireNode(doc, command.id)
      if (command.attachedTo !== null) requireNode(doc, command.attachedTo)
      return {
        doc: { ...doc, nodes: { ...doc.nodes, [command.id]: { ...node, attachedTo: command.attachedTo } } },
        inverse: { kind: 'setAttachment', id: command.id, attachedTo: node.attachedTo }
      }
    }

    case 'setWaypoints': {
      const edge = requireEdge(doc, command.id)
      return {
        doc: { ...doc, edges: { ...doc.edges, [command.id]: { ...edge, waypoints: command.waypoints } } },
        inverse: { kind: 'setWaypoints', id: command.id, waypoints: edge.waypoints }
      }
    }

    case 'reorderNode': {
      const from = doc.nodeOrder.indexOf(command.id)
      if (from === -1) throw new ModelError(`Node ${command.id} does not exist`)
      const rest = doc.nodeOrder.filter((id) => id !== command.id)
      const to = Math.max(0, Math.min(rest.length, command.index))
      return {
        doc: { ...doc, nodeOrder: insertAt(rest, command.id, to) },
        inverse: { kind: 'reorderNode', id: command.id, index: from }
      }
    }

    case 'setType': {
      // A type change is different from a property change: in UML the edge type
      // decides the meaning -- inheritance is not an association with a different
      // coat of paint.
      const node = doc.nodes[command.id]
      if (node) {
        return {
          doc: { ...doc, nodes: { ...doc.nodes, [command.id]: { ...node, type: command.type } } },
          inverse: { kind: 'setType', id: command.id, type: node.type }
        }
      }
      const edge = requireEdge(doc, command.id)
      return {
        doc: { ...doc, edges: { ...doc.edges, [command.id]: { ...edge, type: command.type } } },
        inverse: { kind: 'setType', id: command.id, type: edge.type }
      }
    }

    case 'setDocumentAttrs': {
      return {
        doc: { ...doc, attrs: mergeAttrs(doc.attrs, command.attrs) },
        inverse: { kind: 'setDocumentAttrs', attrs: previousAttrs(doc.attrs, command.attrs) }
      }
    }

    case 'batch': {
      let current = doc
      const inverses: Command[] = []
      for (const sub of command.commands) {
        const applied = execute(current, sub)
        current = applied.doc
        // Reverse order: what was done last is undone first.
        inverses.unshift(applied.inverse)
      }
      return { doc: current, inverse: { kind: 'batch', commands: inverses } }
    }
  }
}

/** If `parent` were a descendant of `id`, a cycle would result. */
function wouldCycle(doc: ModelDocument, id: NodeId, parent: NodeId): boolean {
  let cursor: NodeId | null = parent
  const seen = new Set<NodeId>()
  while (cursor) {
    if (cursor === id) return true
    if (seen.has(cursor)) return true
    seen.add(cursor)
    cursor = doc.nodes[cursor]?.parent ?? null
  }
  return false
}
