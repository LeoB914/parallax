import type { Command } from '../model/commands'
import { expandDependents } from '../model/edits'
import { nextId } from '../model/ids'
import type { ElementId, ModelDocument, ModelEdge, ModelNode, NodeId } from '../model/types'
import type { LanguageId } from '../state/languages'

/**
 * Model fragments for the clipboard.
 *
 * Copied as text so the fragment can travel between windows, tabs and even
 * into a text file. On paste every element gets new ids -- otherwise two
 * copies in the same model would collide.
 */

export const FRAGMENT_FORMAT = 'parallax-fragment'
export const FRAGMENT_VERSION = 1

export interface Fragment {
  format: typeof FRAGMENT_FORMAT
  version: number
  language: LanguageId
  nodes: ModelNode[]
  edges: ModelEdge[]
}

/**
 * Cuts out a coherent fragment.
 *
 * Children and attached boundary events come along -- a subprocess without
 * its content or an activity without its boundary event would not be a
 * meaningful fragment. Edges come along if *both* ends are included.
 */
export function extractFragment(doc: ModelDocument, ids: readonly ElementId[]): Fragment {
  const nodeIds = expandDependents(
    doc,
    ids.filter((id) => doc.nodes[id])
  )
  const inside = new Set(nodeIds)

  const nodes = doc.nodeOrder
    .filter((id) => inside.has(id))
    .map((id) => {
      const node = doc.nodes[id]!
      return {
        ...node,
        // Cut relations to the outside: they make no sense in the fragment.
        parent: node.parent && inside.has(node.parent) ? node.parent : null,
        attachedTo: node.attachedTo && inside.has(node.attachedTo) ? node.attachedTo : null
      }
    })

  const chosenEdges = new Set(ids.filter((id) => doc.edges[id]))
  const edges = doc.edgeOrder
    .map((id) => doc.edges[id]!)
    .filter((edge) => {
      const bothEnds = inside.has(edge.source) && inside.has(edge.target)
      return bothEnds || (chosenEdges.has(edge.id) && bothEnds)
    })

  return { format: FRAGMENT_FORMAT, version: FRAGMENT_VERSION, language: doc.language, nodes, edges }
}

export function fragmentToText(fragment: Fragment): string {
  return JSON.stringify(fragment)
}

/** Returns null if the text is not a fragment -- that is not an error. */
export function parseFragment(text: string): Fragment | null {
  try {
    const raw = JSON.parse(text) as Partial<Fragment>
    if (raw.format !== FRAGMENT_FORMAT) return null
    if (typeof raw.version !== 'number' || raw.version > FRAGMENT_VERSION) return null
    if (!Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) return null
    return raw as Fragment
  } catch {
    return null
  }
}

export function isEmpty(fragment: Fragment): boolean {
  return fragment.nodes.length === 0 && fragment.edges.length === 0
}

export interface Insertion {
  command: Command
  /** The newly created elements -- selected right afterwards. */
  ids: ElementId[]
}

/**
 * Pastes a fragment.
 *
 * @param parent  Container to paste into (e.g. a pool under the pointer).
 */
export function insertFragment(
  fragment: Fragment,
  offset: { x: number; y: number },
  parent: NodeId | null = null
): Insertion {
  const newId = new Map<string, string>()
  for (const node of fragment.nodes) newId.set(node.id, nextId('n'))
  for (const edge of fragment.edges) newId.set(edge.id, nextId('e'))

  const commands: Command[] = []
  const ids: ElementId[] = []

  for (const node of fragment.nodes) {
    const id = newId.get(node.id)!
    const fresh: ModelNode = {
      ...node,
      id,
      x: node.x + offset.x,
      y: node.y + offset.y,
      // Redirect inner relations; whatever pointed outside was already cut.
      parent: node.parent ? (newId.get(node.parent) ?? null) : parent,
      attachedTo: node.attachedTo ? (newId.get(node.attachedTo) ?? null) : null
    }
    commands.push({ kind: 'createNode', node: fresh })
    ids.push(id)
  }

  for (const edge of fragment.edges) {
    const source = newId.get(edge.source)
    const target = newId.get(edge.target)
    if (!source || !target) continue
    const id = newId.get(edge.id)!
    const fresh: ModelEdge = {
      ...edge,
      id,
      source,
      target,
      waypoints: edge.waypoints.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y }))
    }
    commands.push({ kind: 'createEdge', edge: fresh })
    ids.push(id)
  }

  return { command: { kind: 'batch', commands }, ids }
}
