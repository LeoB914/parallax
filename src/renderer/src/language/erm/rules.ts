import type { ModelDocument, ModelEdge, ModelNode, NodeId } from '../../model/types'
import type { ConnectVerdict, Problem } from '../types'
import { NOTATIONS, type NotationContext, notationByKey } from './notations'

export { NOTATIONS, notationByKey } from './notations'

/**
 * The semantics of the entity-relationship model.
 *
 * Peculiarity of this notation: it is read in several notations -- Chen,
 * min-max and crow's foot. The model behind it is the same; only the edge
 * labels differ. That is exactly what the document's notation setting is
 * for.
 */

export const ENTITY = 'erm:Entity'
export const WEAK_ENTITY = 'erm:WeakEntity'
export const RELATIONSHIP = 'erm:Relationship'
export const WEAK_RELATIONSHIP = 'erm:WeakRelationship'
export const ATTRIBUTE = 'erm:Attribute'

export const PARTICIPATION = 'erm:Participation'
export const HAS = 'erm:Has'

const ENTITIES = new Set([ENTITY, WEAK_ENTITY])
const RELATIONSHIPS = new Set([RELATIONSHIP, WEAK_RELATIONSHIP])

export const isEntity = (type: string) => ENTITIES.has(type)
export const isRelationship = (type: string) => RELATIONSHIPS.has(type)
export const isAttribute = (type: string) => type === ATTRIBUTE

// --- Notation --------------------------------------------------------------

export type Notation = string

export function notationOf(doc: ModelDocument): Notation {
  const value = doc.attrs['notation']
  return typeof value === 'string' && NOTATIONS.some((n) => n.key === value) ? value : NOTATIONS[0]!.key
}

/** Lower bound of participation: 0 = optional, 1 = mandatory. */
export function minOf(edge: ModelEdge): number {
  return edge.attrs['min'] === 1 ? 1 : 0
}

/** Upper bound: 1 or unbounded. */
export function maxOf(edge: ModelEdge): 1 | 'n' {
  return edge.attrs['max'] === 1 ? 1 : 'n'
}

/** The participation edges of a relationship, in drawing order. */
export function participationsOf(doc: ModelDocument, relationship: NodeId): ModelEdge[] {
  return doc.edgeOrder
    .map((id) => doc.edges[id]!)
    .filter(
      (edge) =>
        edge.type === PARTICIPATION && (edge.source === relationship || edge.target === relationship)
    )
}

/** The element at the other end of a participation edge. */
export function entitySideOf(doc: ModelDocument, edge: ModelEdge): ModelNode | undefined {
  const a = doc.nodes[edge.source]
  const b = doc.nodes[edge.target]
  if (a && isEntity(a.type)) return a
  if (b && isEntity(b.type)) return b
  return undefined
}

export function relationshipSideOf(doc: ModelDocument, edge: ModelEdge): ModelNode | undefined {
  const a = doc.nodes[edge.source]
  const b = doc.nodes[edge.target]
  if (a && isRelationship(a.type)) return a
  if (b && isRelationship(b.type)) return b
  return undefined
}

/**
 * Gathers everything a notation needs to draw -- in particular the value of
 * the other side, without which notations reading "across" cannot be
 * formed.
 */
export function notationContextOf(doc: ModelDocument, edge: ModelEdge): NotationContext | null {
  const relationship = relationshipSideOf(doc, edge)
  if (!relationship) return null
  const all = participationsOf(doc, relationship.id)
  const index = all.findIndex((e) => e.id === edge.id)
  // The other side is only unambiguous for binary relationships.
  const opposite = all.length === 2 ? all.find((e) => e.id !== edge.id) : undefined
  return {
    doc,
    edge,
    own: { min: minOf(edge), max: maxOf(edge) },
    opposite: opposite ? { min: minOf(opposite), max: maxOf(opposite) } : null,
    index: index === -1 ? 0 : index,
    count: all.length
  }
}

export function cardinalityLabel(doc: ModelDocument, edge: ModelEdge, notation: Notation): string {
  const ctx = notationContextOf(doc, edge)
  return ctx ? notationByKey(notation).text(ctx) : ''
}

export function cardinalityMarkers(
  doc: ModelDocument,
  edge: ModelEdge,
  notation: Notation
): { start?: string; end?: string } {
  const ctx = notationContextOf(doc, edge)
  const entry = notationByKey(notation)
  return ctx && entry.markers ? entry.markers(ctx) : {}
}

// --- Connection rules ------------------------------------------------------

const OK: ConnectVerdict = { ok: true }
const no = (reason: string): ConnectVerdict => ({ ok: false, reason })

export function canConnect(
  _doc: ModelDocument,
  source: ModelNode,
  target: ModelNode,
  edgeType: string
): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')

  if (edgeType === HAS) {
    const host = isAttribute(target.type) ? source : target
    const attribute = isAttribute(target.type) ? target : source
    if (!isAttribute(attribute.type)) return no('Such an edge leads to an attribute')
    // Composite attributes hang on other attributes.
    if (isEntity(host.type) || isRelationship(host.type) || isAttribute(host.type)) return OK
    return no('Attributes belong to entities, relationships or other attributes')
  }

  const relationship = isRelationship(source.type) ? source : isRelationship(target.type) ? target : null
  const entity = isEntity(source.type) ? source : isEntity(target.type) ? target : null
  if (relationship && entity) return OK

  if (isEntity(source.type) && isEntity(target.type)) {
    return no('Two entities are connected via a relationship, not directly')
  }
  if (isRelationship(source.type) && isRelationship(target.type)) {
    return no('Two relationships are not connected directly')
  }
  return no('A participation connects an entity with a relationship')
}

export function inferEdgeType(_doc: ModelDocument, source: ModelNode, target: ModelNode): string {
  return isAttribute(source.type) || isAttribute(target.type) ? HAS : PARTICIPATION
}

// --- Model validation-------------------------------------------------------

export function validate(doc: ModelDocument): Problem[] {
  const problems: Problem[] = []
  const add = (severity: 'error' | 'warning', elementId: string, message: string) =>
    problems.push({ severity, elementId, message })

  const notation = notationOf(doc)

  for (const edge of Object.values(doc.edges)) {
    const source = doc.nodes[edge.source]
    const target = doc.nodes[edge.target]
    if (!source || !target) {
      add('error', edge.id, 'The edge is dangling')
      continue
    }
    const verdict = canConnect(doc, source, target, edge.type)
    if (!verdict.ok) add('error', edge.id, verdict.reason ?? 'Invalid edge')
  }

  for (const node of Object.values(doc.nodes)) {
    if (isRelationship(node.type)) {
      const participations = participationsOf(doc, node.id)
      if (participations.length < 2) {
        add('error', node.id, 'A relationship connects at least two entities')
      }
      if (participations.length > 2 && notation !== 'minmax') {
        add(
          'warning',
          node.id,
          'N-ary relationships are only unambiguous in min-max notation'
        )
      }
      continue
    }

    if (isEntity(node.type)) {
      const attribute = attributesOf(doc, node.id)
      const key = attribute.filter((a) => a.attrs['key'] === true)
      if (attribute.length === 0) {
        add('warning', node.id, 'The entity has no attributes')
      } else if (key.length === 0 && node.type === ENTITY) {
        add('warning', node.id, 'No key attribute — the entity cannot be identified uniquely')
      }

      if (node.type === WEAK_ENTITY) {
        // A weak entity needs an identifying relationship to a strong one --
        // otherwise it cannot be addressed at all.
        const identifying = doc.edgeOrder
          .map((id) => doc.edges[id]!)
          .some(
            (edge) =>
              edge.type === PARTICIPATION &&
              (edge.source === node.id || edge.target === node.id) &&
              relationshipSideOf(doc, edge)?.type === WEAK_RELATIONSHIP
          )
        if (!identifying) {
          add('error', node.id, 'A weak entity needs an identifying relationship')
        }
      }
      continue
    }

    if (isAttribute(node.type)) {
      const host = doc.edgeOrder
        .map((id) => doc.edges[id]!)
        .some((edge) => edge.type === HAS && (edge.source === node.id || edge.target === node.id))
      if (!host) add('warning', node.id, 'The attribute belongs to nothing')
    }
  }

  return problems
}

/** Attributes directly attached to an element. */
export function attributesOf(doc: ModelDocument, owner: NodeId): ModelNode[] {
  const result: ModelNode[] = []
  for (const id of doc.edgeOrder) {
    const edge = doc.edges[id]!
    if (edge.type !== HAS) continue
    const otherOne =
      edge.source === owner ? doc.nodes[edge.target] : edge.target === owner ? doc.nodes[edge.source] : undefined
    if (otherOne && isAttribute(otherOne.type)) result.push(otherOne)
  }
  return result
}
