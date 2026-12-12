import type { ModelDocument, ModelNode, NodeId } from '../../model/types'
import type { ConnectVerdict, Problem } from '../types'

/**
 * The semantics of the UML class diagram.
 *
 * It is the most used of the diagram types and at the same time the basis
 * of the others: its relationship types -- inheritance, realisation,
 * aggregation, composition, dependency -- apply there too. Which other types
 * exist and which rules apply in them is in `kinds.ts`; which rule applies
 * in the end is decided by `connect.ts`.
 */

export const CLASS = 'uml:Class'
export const INTERFACE = 'uml:Interface'
export const ENUMERATION = 'uml:Enumeration'
export const PACKAGE = 'uml:Package'
export const NOTE = 'uml:Note'

export const ASSOCIATION = 'uml:Association'
export const AGGREGATION = 'uml:Aggregation'
export const COMPOSITION = 'uml:Composition'
export const GENERALIZATION = 'uml:Generalization'
export const REALIZATION = 'uml:Realization'
export const DEPENDENCY = 'uml:Dependency'

const CLASSIFIERS = new Set([CLASS, INTERFACE, ENUMERATION])
export const isClassifier = (type: string) => CLASSIFIERS.has(type)

export const EDGE_LABELS: Record<string, string> = {
  [ASSOCIATION]: 'Association',
  [AGGREGATION]: 'Aggregation',
  [COMPOSITION]: 'Composition',
  [GENERALIZATION]: 'Generalisation',
  [REALIZATION]: 'Realisation',
  [DEPENDENCY]: 'Dependency'
}

/** Lines of a multi-line attribute field, without empty lines. */
export function lines(node: ModelNode, key: string): string[] {
  const value = node.attrs[key]
  if (typeof value !== 'string') return []
  return value
    .split('\n')
    .map((z) => z.trim())
    .filter((z) => z !== '')
}

const OK: ConnectVerdict = { ok: true }
const no = (reason: string): ConnectVerdict => ({ ok: false, reason })

export function canConnect(
  _doc: ModelDocument,
  source: ModelNode,
  target: ModelNode,
  edgeType: string
): ConnectVerdict {
  if (source.id === target.id && edgeType !== ASSOCIATION) {
    return no('Only an association may lead back to the same element')
  }

  // Notes hang on any element via dashed lines.
  if (source.type === NOTE || target.type === NOTE) {
    return edgeType === DEPENDENCY ? OK : no('A note is attached via a dashed line')
  }

  switch (edgeType) {
    case GENERALIZATION: {
      if (!isClassifier(source.type) || !isClassifier(target.type)) {
        return no('Generalisation exists between classifiers')
      }
      if (source.type !== target.type) {
        return no('Generalisation exists between elements of the same kind — from a class to an interface use a realisation')
      }
      return OK
    }
    case REALIZATION: {
      if (source.type !== CLASS) return no('A realisation starts at a class')
      if (target.type !== INTERFACE) return no('A realisation leads to an interface')
      return OK
    }
    case AGGREGATION:
    case COMPOSITION:
    case ASSOCIATION: {
      if (!isClassifier(source.type) || !isClassifier(target.type)) {
        return no('Associations exist between classifiers')
      }
      return OK
    }
    default:
      return OK
  }
}

/**
 * Suggested connection type. Between two classifiers of the same kind the
 * association is the common case; inheritance is chosen explicitly in the
 * properties panel.
 */
export function inferEdgeType(_doc: ModelDocument, source: ModelNode, target: ModelNode): string {
  if (source.type === NOTE || target.type === NOTE) return DEPENDENCY
  if (source.type === CLASS && target.type === INTERFACE) return REALIZATION
  if (source.type === PACKAGE || target.type === PACKAGE) return DEPENDENCY
  return ASSOCIATION
}

/** Inheritance relations as a successor map. */
function superclasses(doc: ModelDocument): Map<NodeId, NodeId[]> {
  const map = new Map<NodeId, NodeId[]>()
  for (const edge of Object.values(doc.edges)) {
    if (edge.type !== GENERALIZATION && edge.type !== REALIZATION) continue
    map.set(edge.source, [...(map.get(edge.source) ?? []), edge.target])
  }
  return map
}

export function validate(doc: ModelDocument): Problem[] {
  const problems: Problem[] = []
  const add = (severity: 'error' | 'warning', elementId: string, message: string) =>
    problems.push({ severity, elementId, message })

  for (const edge of Object.values(doc.edges)) {
    const source = doc.nodes[edge.source]
    const target = doc.nodes[edge.target]
    if (!source || !target) {
      add('error', edge.id, 'The connection is dangling')
      continue
    }
    const verdict = canConnect(doc, source, target, edge.type)
    if (!verdict.ok) add('error', edge.id, verdict.reason ?? 'Invalid connection')
  }

  // Inheritance cycles: a class cannot inherit from itself indirectly.
  const upper = superclasses(doc)
  const state = new Map<NodeId, 'visiting' | 'done'>()
  const search = (id: NodeId): boolean => {
    const visitState = state.get(id)
    if (visitState === 'visiting') return true
    if (visitState === 'done') return false
    state.set(id, 'visiting')
    for (const next of upper.get(id) ?? []) {
      if (search(next)) {
        add('error', id, 'Inheritance cycle — the class indirectly inherits from itself')
        state.set(id, 'done')
        return true
      }
    }
    state.set(id, 'done')
    return false
  }
  for (const id of doc.nodeOrder) if (isClassifier(doc.nodes[id]!.type)) search(id)

  // A part belongs to at most one whole -- that is the difference between
  // composition and aggregation.
  const whole = new Map<NodeId, number>()
  for (const edge of Object.values(doc.edges)) {
    if (edge.type !== COMPOSITION) continue
    whole.set(edge.target, (whole.get(edge.target) ?? 0) + 1)
  }
  for (const [id, count] of whole) {
    if (count > 1) {
      add('error', id, 'A part belongs to at most one whole — several compositions are not allowed')
    }
  }

  for (const node of Object.values(doc.nodes)) {
    if (!isClassifier(node.type)) continue
    const name = node.attrs['name']
    if (typeof name !== 'string' || name.trim() === '') {
      add('warning', node.id, 'The classifier has no name')
    }
    if (node.type === INTERFACE && lines(node, 'attributes').length > 0) {
      add('warning', node.id, 'Interfaces usually define no attributes')
    }
  }

  return problems
}
