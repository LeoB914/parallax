import type { ModelDocument, ModelEdge, NodeId } from '../../model/types'
import { capacityOf, isInhibitor, isPlace, isTransition, tokensOf, weightOf } from './rules'

/**
 * The firing behaviour of a Petri net.
 *
 * Why Petri nets are in this tool at all: they are the only one of the five
 * notations with executable meaning. A model can therefore not only be
 * inspected but played through -- and whoever later maps an EPC here can
 * check it for deadlocks instead of just looking at it.
 *
 * Pure and without knowledge of the UI, so fully testable.
 */

/** Marking: how many tokens lie on which place. */
export type Marking = Readonly<Record<NodeId, number>>

export function initialMarking(doc: ModelDocument): Marking {
  const marking: Record<NodeId, number> = {}
  for (const node of Object.values(doc.nodes)) {
    if (isPlace(node.type)) marking[node.id] = tokensOf(node)
  }
  return marking
}

interface Edges {
  incoming: ModelEdge[]
  outgoing: ModelEdge[]
}

/** Incoming and outgoing arcs per transition, collected once up front. */
function edgesPerTransition(doc: ModelDocument): Map<NodeId, Edges> {
  const map = new Map<NodeId, Edges>()
  const hole = (id: NodeId): Edges => {
    let k = map.get(id)
    if (!k) {
      k = { incoming: [], outgoing: [] }
      map.set(id, k)
    }
    return k
  }
  for (const node of Object.values(doc.nodes)) {
    if (isTransition(node.type)) hole(node.id)
  }
  for (const edge of Object.values(doc.edges)) {
    const source = doc.nodes[edge.source]
    const target = doc.nodes[edge.target]
    if (!source || !target) continue
    if (isPlace(source.type) && isTransition(target.type)) hole(target.id).incoming.push(edge)
    else if (isTransition(source.type) && isPlace(target.type)) hole(source.id).outgoing.push(edge)
  }
  return map
}

/**
 * Can this transition fire?
 *
 * Conditions: every input place holds at least the arc weight; every
 * inhibitor arc demands the opposite (fewer than the weight); and no output
 * place exceeds its capacity.
 */
export function isEnabled(doc: ModelDocument, marking: Marking, transition: NodeId): boolean {
  const edges = edgesPerTransition(doc).get(transition)
  if (!edges) return false
  return check(doc, marking, edges)
}

function check(doc: ModelDocument, marking: Marking, edges: Edges): boolean {
  // Without input there would be no condition -- such a transition could fire
  // endlessly. It still counts as enabled; validation points it out
  // separately.
  for (const edge of edges.incoming) {
    const tokens = marking[edge.source] ?? 0
    const weight = weightOf(edge)
    if (isInhibitor(edge)) {
      if (tokens >= weight) return false
    } else if (tokens < weight) {
      return false
    }
  }
  for (const edge of edges.outgoing) {
    const target = doc.nodes[edge.target]
    if (!target) continue
    const capacity = capacityOf(target)
    if (capacity === Infinity) continue
    if ((marking[edge.target] ?? 0) + weightOf(edge) > capacity) return false
  }
  return true
}

/** All currently enabled transitions, in drawing order. */
export function enabledTransitions(doc: ModelDocument, marking: Marking): NodeId[] {
  const edges = edgesPerTransition(doc)
  return doc.nodeOrder.filter((id) => {
    const k = edges.get(id)
    return k !== undefined && check(doc, marking, k)
  })
}

/**
 * Fires a transition and returns the new marking.
 * If it is not enabled, the marking stays unchanged.
 */
export function fire(doc: ModelDocument, marking: Marking, transition: NodeId): Marking {
  const edges = edgesPerTransition(doc).get(transition)
  if (!edges || !check(doc, marking, edges)) return marking

  const next: Record<NodeId, number> = { ...marking }
  // Inhibitor arcs only check, they take no tokens away.
  for (const edge of edges.incoming) {
    if (isInhibitor(edge)) continue
    next[edge.source] = (next[edge.source] ?? 0) - weightOf(edge)
  }
  for (const edge of edges.outgoing) {
    next[edge.target] = (next[edge.target] ?? 0) + weightOf(edge)
  }
  return next
}

/** Is the net deadlocked -- i.e. no transition enabled any more? */
export function isDeadlocked(doc: ModelDocument, marking: Marking): boolean {
  return enabledTransitions(doc, marking).length === 0
}

export function totalTokens(marking: Marking): number {
  return Object.values(marking).reduce((n, m) => n + m, 0)
}
