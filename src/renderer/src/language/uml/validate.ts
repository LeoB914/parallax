import type { ModelDocument } from '../../model/types'
import type { Problem } from '../types'
import { canConnect } from './connect'
import { MESSAGE_TYPES, kindOf, nodeTypesOf } from './kinds'
import { validate as validateClassDiagram } from './rules'
import {
  ACTOR,
  FINAL_NODE,
  FLOW_FINAL,
  FRAGMENT,
  INITIAL_NODE,
  LIFELINE,
  TERMINATE,
  USE_CASE
} from './shapes-more'

/**
 * Validation across all UML diagram types.
 *
 * Common to all: no dangling edges, no invalid connections, no foreign
 * elements. Beyond that every type has a few conditions of its own -- a
 * state diagram without an initial state, for example, does not say where
 * it starts.
 */
export function validate(doc: ModelDocument): Problem[] {
  const kind = kindOf(doc)
  if (kind.key === 'class') return validateClassDiagram(doc)

  const problems: Problem[] = []
  const add = (severity: 'error' | 'warning', elementId: string, message: string) =>
    problems.push({ severity, elementId, message })

  const allowed = nodeTypesOf(kind)
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id]!
    if (!allowed.has(node.type)) {
      add('error', id, `This element does not belong in a ${kind.label}`)
    }
  }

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

  const node = (type: string) => doc.nodeOrder.filter((id) => doc.nodes[id]!.type === type)
  const hasOutput = (id: string) => Object.values(doc.edges).some((e) => e.source === id)
  const hasInput = (id: string) => Object.values(doc.edges).some((e) => e.target === id)

  switch (kind.key) {
    case 'state':
    case 'activity': {
      const start = node(INITIAL_NODE)
      if (doc.nodeOrder.length > 0 && start.length === 0) {
        add('warning', doc.nodeOrder[0]!, 'No initial node — the diagram does not say where it starts')
      }
      for (const id of start) {
        if (!hasOutput(id)) add('warning', id, 'The initial node leads nowhere')
      }
      const ends = [...node(FINAL_NODE), ...node(FLOW_FINAL), ...node(TERMINATE)]
      for (const id of ends) {
        if (!hasInput(id)) add('warning', id, 'The final node is never reached')
      }
      // A dead end is not an error, but almost always an oversight.
      for (const id of doc.nodeOrder) {
        const node = doc.nodes[id]!
        if (ends.includes(id) || node.type === INITIAL_NODE) continue
        if (!allowed.has(node.type)) continue
        if (!hasOutput(id)) {
          add('warning', id, 'Dead end — no transition leads on from here')
        }
      }
      break
    }

    case 'sequence': {
      const lines = node(LIFELINE)
      if (lines.length === 1) {
        add('warning', lines[0]!, 'A single lifeline does not show an interaction yet')
      }
      for (const edge of Object.values(doc.edges)) {
        if (!MESSAGE_TYPES.includes(edge.type)) continue
        const name = edge.attrs['name']
        if (typeof name !== 'string' || name.trim() === '') {
          add('warning', edge.id, 'The message has no name')
        }
      }
      for (const id of node(FRAGMENT)) {
        const operator = doc.nodes[id]!.attrs['operator']
        if (typeof operator !== 'string' || operator.trim() === '') {
          add('warning', id, 'The fragment has no operator (alt, opt, loop, par, …)')
        }
      }
      break
    }

    case 'usecase': {
      for (const id of node(USE_CASE)) {
        const involved = Object.values(doc.edges).some((e) => {
          const other = e.source === id ? doc.nodes[e.target] : e.target === id ? doc.nodes[e.source] : null
          return other?.type === ACTOR
        })
        if (!involved) {
          add('warning', id, 'No actor uses this use case')
        }
      }
      for (const id of node(ACTOR)) {
        if (!hasOutput(id) && !hasInput(id)) {
          add('warning', id, 'The actor has no task in the system')
        }
      }
      break
    }

    default:
      break
  }

  // Nameless elements stand out in every type.
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id]!
    if (!allowed.has(node.type)) continue
    const shape = kind.palette.some((g) => g.types.includes(node.type))
    if (!shape) continue
    if (NAMED.has(node.type)) {
      const name = node.attrs['name']
      if (typeof name !== 'string' || name.trim() === '') {
        add('warning', id, 'The element has no name')
      }
    }
  }

  return problems
}

/**
 * Elements for which a missing name is a defect. An initial node or a fork
 * carries none -- and that is right.
 */
const NAMED = new Set([
  'uml:State',
  'uml:CompositeState',
  'uml:Action',
  'uml:ObjectNode',
  'uml:UseCase',
  'uml:Actor',
  'uml:Lifeline',
  'uml:Object',
  'uml:Component',
  'uml:DeploymentNode',
  'uml:Artifact',
  'uml:SystemBoundary',
  'uml:Interface'
])
