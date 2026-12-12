import type { ModelDocument, ModelEdge, ModelNode } from '../../model/types'
import type { ConnectVerdict, Problem } from '../types'

/**
 * The semantics of the Petri net.
 *
 * The smallest of all five notations -- three element kinds -- and at the
 * same time the only one with executable meaning. That is exactly why it is
 * here: a Petri net can not only be drawn but fired. And because other
 * notations can be mapped onto it, it later becomes the touchstone for them.
 */

export const PLACE = 'petri:Place'
export const TRANSITION = 'petri:Transition'
export const ARC = 'petri:Arc'

export const isPlace = (type: string) => type === PLACE
export const isTransition = (type: string) => type === TRANSITION

const OK: ConnectVerdict = { ok: true }
const no = (reason: string): ConnectVerdict => ({ ok: false, reason })

/** Number of tokens on a place; invalid values count as zero. */
export function tokensOf(node: ModelNode): number {
  const value = node.attrs['tokens']
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0
}

/** Capacity of a place, or unbounded. */
export function capacityOf(node: ModelNode): number {
  const value = node.attrs['capacity']
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : Infinity
}

/** Weight of an arc; at least one. */
export function weightOf(edge: ModelEdge): number {
  const value = edge.attrs['weight']
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1
}

/**
 * Inhibitor arc: allows firing only while the place holds *fewer* tokens
 * than the weight. A common extension -- without it "only if empty"
 * conditions cannot be expressed.
 */
export function isInhibitor(edge: ModelEdge): boolean {
  return edge.attrs['inhibitor'] === true
}

/**
 * A Petri net is bipartite: arcs always run between a place and a
 * transition, never between two elements of the same kind.
 */
export function canConnect(
  _doc: ModelDocument,
  source: ModelNode,
  target: ModelNode
): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  if (isPlace(source.type) && isTransition(target.type)) return OK
  if (isTransition(source.type) && isPlace(target.type)) return OK
  if (isPlace(source.type) && isPlace(target.type)) {
    return no('No arc runs between two places — a transition belongs in between')
  }
  if (isTransition(source.type) && isTransition(target.type)) {
    return no('No arc runs between two transitions — a place belongs in between')
  }
  return no('Arcs only connect places and transitions')
}

export function validate(doc: ModelDocument): Problem[] {
  const problems: Problem[] = []
  const add = (severity: 'error' | 'warning', elementId: string, message: string) =>
    problems.push({ severity, elementId, message })

  const input = new Map<string, number>()
  const output = new Map<string, number>()
  for (const edge of Object.values(doc.edges)) {
    output.set(edge.source, (output.get(edge.source) ?? 0) + 1)
    input.set(edge.target, (input.get(edge.target) ?? 0) + 1)

    const source = doc.nodes[edge.source]
    const target = doc.nodes[edge.target]
    if (!source || !target) {
      add('error', edge.id, 'The edge is dangling')
      continue
    }
    const verdict = canConnect(doc, source, target)
    if (!verdict.ok) add('error', edge.id, verdict.reason ?? 'Invalid edge')

    // Inhibitor arcs always lead to a transition, never away from it.
    if (isInhibitor(edge) && !isTransition(target.type)) {
      add('error', edge.id, 'An inhibitor arc leads from a place to a transition')
    }
  }

  for (const node of Object.values(doc.nodes)) {
    const incoming = input.get(node.id) ?? 0
    const outgoing = output.get(node.id) ?? 0

    if (incoming === 0 && outgoing === 0) {
      add('warning', node.id, 'The element is not part of the net')
      continue
    }

    if (isTransition(node.type)) {
      // A transition without input fires indefinitely and creates tokens out of
      // nothing; one without output destroys them.
      if (incoming === 0) add('warning', node.id, 'Transition without input — it can fire any number of times')
      if (outgoing === 0) add('warning', node.id, 'Transition without output — fired tokens disappear')
    }

    if (isPlace(node.type)) {
      const tokens = tokensOf(node)
      const capacity = capacityOf(node)
      if (tokens > capacity) {
        add('error', node.id, `The initial marking (${tokens}) exceeds the capacity (${capacity})`)
      }
      const raw = node.attrs['tokens']
      if (typeof raw === 'number' && (raw < 0 || !Number.isInteger(raw))) {
        add('error', node.id, 'The number of tokens must be a non-negative integer')
      }
    }
  }

  return problems
}
