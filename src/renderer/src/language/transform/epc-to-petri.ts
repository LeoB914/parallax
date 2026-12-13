import { execute } from '../../model/commands'
import { makeEdge, makeNode } from '../../model/edits'
import { type ModelDocument, type ModelNode, type NodeId, emptyDocument } from '../../model/types'
import { AND, CONTROL_FLOW, EVENT, FUNCTION, OR, PATH, XOR, isConnector } from '../epc/rules'
import { ARC, PLACE, TRANSITION } from '../petri/rules'

/**
 * Translate an event-driven process chain into a Petri net.
 *
 * The real gain of a shared core: an EPC describes a process without
 * defining it -- it can be looked at, not checked. A Petri net, on the other
 * hand, has executable meaning. After this translation a process chain can
 * be played through and examined for deadlocks, and with the PNML export
 * also formally verified in an analysis tool.
 *
 * The mapping follows the usual approach:
 *  - event     -> place
 *  - function  -> transition
 *
 * That way the alternation of event and function already fits the bipartite
 * structure of the Petri net. Connectors dissolve where the meaning arises
 * by itself and are replaced by silent elements otherwise:
 *
 *  - A place with several outgoing transitions already is a choice -- an
 *    XOR split after an event therefore needs nothing.
 *  - A transition with several output places already is a parallel split --
 *    neither does an AND split after a function.
 *  - In the reverse cases the meaning is missing and is established by a
 *    silent transition or an intermediate place.
 */

export interface TransformResult {
  document: ModelDocument
  warnings: string[]
}

type PetriKind = 'place' | 'transition'

const PLACE_SIZE = 48
const TRANSITION_SIZE = 48

function kindOf(node: ModelNode): PetriKind | null {
  if (node.type === EVENT) return 'place'
  // The process path stands for another process -- in the net a transition
  // that hands the flow over to it.
  if (node.type === FUNCTION || node.type === PATH) return 'transition'
  return null
}

export function epcToPetri(source: ModelDocument, title: string): TransformResult {
  const warnings: string[] = []
  let target = emptyDocument('petri')

  const nameOf = (n: ModelNode, fallback: string): string => {
    const value = n.attrs['name']
    return typeof value === 'string' && value.trim() !== '' ? value : fallback
  }

  /** Creates a place or transition and returns its id. */
  const create = (
    kind: PetriKind,
    x: number,
    y: number,
    attrs: Record<string, unknown> = {}
  ): NodeId => {
    const size = kind === 'place' ? PLACE_SIZE : TRANSITION_SIZE
    const node = makeNode({
      type: kind === 'place' ? PLACE : TRANSITION,
      x,
      y,
      width: size,
      height: size,
      attrs
    })
    target = execute(target, { kind: 'createNode', node }).doc
    return node.id
  }

  const link = (from: NodeId, to: NodeId) => {
    target = execute(target, { kind: 'createEdge', edge: makeEdge(ARC, from, to) }).doc
  }

  // --- Collect the source's control flow ---
  const successors = new Map<NodeId, NodeId[]>()
  const predecessors = new Map<NodeId, NodeId[]>()
  for (const id of source.edgeOrder) {
    const edge = source.edges[id]!
    if (edge.type !== CONTROL_FLOW) continue
    successors.set(edge.source, [...(successors.get(edge.source) ?? []), edge.target])
    predecessors.set(edge.target, [...(predecessors.get(edge.target) ?? []), edge.source])
  }

  // --- Map events and functions ---
  const mapped = new Map<NodeId, NodeId>()
  for (const id of source.nodeOrder) {
    const node = source.nodes[id]!
    const kind = kindOf(node)
    if (!kind) continue
    // A start event carries the initial token -- only then can the net actually
    // fire afterwards.
    const startEvent = kind === 'place' && (predecessors.get(id)?.length ?? 0) === 0
    const size = kind === 'place' ? PLACE_SIZE : TRANSITION_SIZE
    mapped.set(
      id,
      create(kind, node.x + node.width / 2 - size / 2, node.y + node.height / 2 - size / 2, {
        name: nameOf(node, kind === 'place' ? 'State' : 'Step'),
        ...(startEvent ? { tokens: 1 } : {})
      })
    )
  }

  // --- Edges between mapped elements ---
  for (const id of source.edgeOrder) {
    const edge = source.edges[id]!
    if (edge.type !== CONTROL_FLOW) continue
    const from = mapped.get(edge.source)
    const to = mapped.get(edge.target)
    if (from && to) link(from, to)
  }

  // A process interface at the start hands over from another process. Without
  // a marked place in front, its transition would be enabled forever.
  for (const id of source.nodeOrder) {
    const node = source.nodes[id]!
    const transition = mapped.get(id)
    if (node.type !== PATH || !transition || (predecessors.get(id)?.length ?? 0) > 0) continue
    const handover = create('place', node.x + node.width / 2 - PLACE_SIZE / 2, node.y - PLACE_SIZE - 24, {
      name: nameOf(node, 'Previous process'),
      tokens: 1
    })
    link(handover, transition)
  }

  // --- Connectors ----
  for (const id of source.nodeOrder) {
    const connector = source.nodes[id]!
    if (!isConnector(connector.type)) continue

    const incoming = (predecessors.get(id) ?? []).map((n) => source.nodes[n]).filter((n): n is ModelNode => !!n)
    const outgoing = (successors.get(id) ?? []).map((n) => source.nodes[n]).filter((n): n is ModelNode => !!n)
    const name = nameOf(connector, 'Connector')

    if (incoming.some(isConnectorNode) || outgoing.some(isConnectorNode)) {
      warnings.push(
        `The ${labelText(connector.type)} connector “${name}” borders on another connector. Chained connectors are not translated — please put an event or a function in between.`
      )
      continue
    }

    const inKinds = new Set(incoming.map(kindOf))
    const outKinds = new Set(outgoing.map(kindOf))
    if (inKinds.size > 1 || outKinds.size > 1 || inKinds.has(null) || outKinds.has(null)) {
      warnings.push(`The connector “${name}” connects mixed elements and was skipped.`)
      continue
    }
    const inKind = [...inKinds][0] ?? null
    const outKind = [...outKinds][0] ?? null
    if (incoming.length === 0 || outgoing.length === 0) {
      warnings.push(`The connector “${name}” is connected on one side only and was skipped.`)
      continue
    }

    if (connector.type === OR) {
      warnings.push(
        `The OR connector “${name}” cannot be mapped exactly to a place/transition net — it was treated like an XOR.`
      )
    }
    const choosing = connector.type === XOR || connector.type === OR
    const sameDirection = connector.type === AND

    const cx = connector.x + connector.width / 2
    const cy = connector.y + connector.height / 2
    const silentName = `τ ${name}`

    const inIds = incoming.map((n) => mapped.get(n.id)!).filter(Boolean)
    const outIds = outgoing.map((n) => mapped.get(n.id)!).filter(Boolean)

    // --- Splits ---
    if (incoming.length === 1 && outgoing.length > 1) {
      const sourceId = inIds[0]!
      if (inKind === 'place' && outKind === 'transition') {
        if (choosing) {
          // A place with several following transitions *is* the choice.
          for (const z of outIds) link(sourceId, z)
        } else {
          // A parallel split needs a silent transition that marks all branches.
          const tau = create('transition', cx - 24, cy - 24, { name: silentName })
          link(sourceId, tau)
          outIds.forEach((z, i) => {
            const p = create('place', cx + 60, cy - 60 + i * 70, { name: `${name} ${i + 1}` })
            link(tau, p)
            link(p, z)
          })
        }
      } else if (inKind === 'transition' && outKind === 'place') {
        if (sameDirection) {
          // A transition with several output places *is* the parallel split.
          for (const z of outIds) link(sourceId, z)
        } else {
          // A choice needs an intermediate place and a silent transition per branch.
          const p = create('place', cx - 24, cy - 24, { name })
          link(sourceId, p)
          outIds.forEach((z, i) => {
            const tau = create('transition', cx + 60, cy - 60 + i * 70, { name: `${silentName} ${i + 1}` })
            link(p, tau)
            link(tau, z)
          })
        }
      }
      continue
    }

    // --- Joins ---
    if (outgoing.length === 1 && incoming.length > 1) {
      const targetId = outIds[0]!
      if (inKind === 'place' && outKind === 'transition') {
        if (sameDirection) {
          // A transition waits for all input places anyway.
          for (const q of inIds) link(q, targetId)
        } else {
          const p = create('place', cx + 24, cy - 24, { name })
          inIds.forEach((q, i) => {
            const tau = create('transition', cx - 70, cy - 60 + i * 70, { name: `${silentName} ${i + 1}` })
            link(q, tau)
            link(tau, p)
          })
          link(p, targetId)
        }
      } else if (inKind === 'transition' && outKind === 'place') {
        if (choosing) {
          // Several transitions into the same place already form an XOR join.
          for (const q of inIds) link(q, targetId)
        } else {
          const tau = create('transition', cx + 24, cy - 24, { name: silentName })
          inIds.forEach((q, i) => {
            const p = create('place', cx - 70, cy - 60 + i * 70, { name: `${name} ${i + 1}` })
            link(q, p)
            link(p, tau)
          })
          link(tau, targetId)
        }
      }
      continue
    }

    warnings.push(
      `The connector “${name}” splits and joins at the same time — that is not allowed in an EPC and was skipped.`
    )
  }

  target = execute(target, { kind: 'setDocumentAttrs', attrs: { origin: title } }).doc
  return { document: target, warnings }
}

function isConnectorNode(node: ModelNode): boolean {
  return isConnector(node.type)
}

function labelText(type: string): string {
  return type === AND ? 'AND' : type === OR ? 'OR' : 'XOR'
}
