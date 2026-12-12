import type { ElementId, ModelDocument, ModelNode } from '../../model/types'
import type { Problem } from '../types'
import {
  canConnect,
  definitionOf,
  eventPositionOf,
  isActivity,
  isDefinitionAllowed,
  isEventSubProcess,
  isFlowNode,
  isGateway,
  poolOf
} from './rules'

/**
 * Semantic validation of a BPMN model.
 *
 * Deliberately separate from the connection rules: those prevent the obvious
 * while drawing, this one finds what only shows in the finished model -- an
 * activity that no path ever leads to, for instance. When importing foreign
 * BPMN files it is also the only check that applies.
 */

export type Severity = Problem['severity']

export type { Problem }

export function validate(doc: ModelDocument): Problem[] {
  const problems: Problem[] = []
  const add = (severity: Severity, elementId: ElementId, message: string) =>
    problems.push({ severity, elementId, message })

  // Count incoming and outgoing sequence flows once up front.
  const incoming = new Map<string, number>()
  const outgoing = new Map<string, number>()
  for (const edge of Object.values(doc.edges)) {
    if (edge.type !== 'bpmn:SequenceFlow') continue
    outgoing.set(edge.source, (outgoing.get(edge.source) ?? 0) + 1)
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1)
  }

  for (const node of Object.values(doc.nodes)) {
    checkEvent(doc, node, add)
    checkBoundary(doc, node, add)
    checkFlow(doc, node, incoming, outgoing, add)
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

  return problems
}

function checkEvent(
  doc: ModelDocument,
  node: ModelNode,
  add: (s: Severity, id: ElementId, m: string) => void
): void {
  const position = eventPositionOf(doc, node)
  if (!position) return
  const definition = definitionOf(node)

  if (!isDefinitionAllowed(definition, position)) {
    add(
      'error',
      node.id,
      `An event in this position cannot be of type “${definition}”`
    )
  }

  // Cancel is bound to a transaction -- the matrix alone is not enough.
  if (definition === 'cancel') {
    if (position === 'boundaryInterrupting') {
      const host = node.attachedTo ? doc.nodes[node.attachedTo] : undefined
      if (host?.type !== 'bpmn:Transaction') {
        add('error', node.id, 'A cancel boundary event belongs on a transaction')
      }
    } else if (position === 'end') {
      const parent = node.parent ? doc.nodes[node.parent] : undefined
      if (parent?.type !== 'bpmn:Transaction') {
        add('error', node.id, 'A cancel end event belongs inside a transaction')
      }
    }
  }

  // Error and compensation can only start an event subprocess as interrupting.
  if (node.type === 'bpmn:StartEvent' && isEventSubProcess(doc.nodes[node.parent ?? ''])) {
    if ((definition === 'error' || definition === 'compensate') && node.attrs['isInterrupting'] === false) {
      add('error', node.id, 'Error and compensation always start interrupting')
    }
  }
}

function checkBoundary(
  doc: ModelDocument,
  node: ModelNode,
  add: (s: Severity, id: ElementId, m: string) => void
): void {
  if (node.type !== 'bpmn:BoundaryEvent') return
  const host = node.attachedTo ? doc.nodes[node.attachedTo] : undefined
  if (!host) {
    add('error', node.id, 'A boundary event must be attached to an activity')
    return
  }
  if (!isActivity(host.type)) {
    add('error', node.id, 'A boundary event can only be attached to activities')
  }
}

function checkFlow(
  doc: ModelDocument,
  node: ModelNode,
  incoming: Map<string, number>,
  outgoing: Map<string, number>,
  add: (s: Severity, id: ElementId, m: string) => void
): void {
  if (!isFlowNode(node.type)) return
  const inCount = incoming.get(node.id) ?? 0
  const outCount = outgoing.get(node.id) ?? 0

  if (node.type === 'bpmn:StartEvent') {
    if (inCount > 0) add('error', node.id, 'A start event has no incoming sequence flow')
    if (outCount === 0) add('warning', node.id, 'No path leads on from the start event')
    return
  }

  if (node.type === 'bpmn:EndEvent') {
    if (outCount > 0) add('error', node.id, 'An end event has no outgoing sequence flow')
    if (inCount === 0) add('warning', node.id, 'No path leads to the end event')
    return
  }

  // Boundary events are attached, not flowed into.
  if (node.type !== 'bpmn:BoundaryEvent' && inCount === 0) {
    add('warning', node.id, 'No incoming sequence flow — the element cannot be reached')
  }
  if (outCount === 0) {
    add('warning', node.id, 'No outgoing sequence flow — the path ends here without an end event')
  }

  if (isGateway(node.type) && inCount === 1 && outCount === 1) {
    add('warning', node.id, 'A gateway with one input and one output does not branch')
  }

  if (node.type === 'bpmn:EventBasedGateway' && outCount > 0) {
    for (const edge of Object.values(doc.edges)) {
      if (edge.type !== 'bpmn:SequenceFlow' || edge.source !== node.id) continue
      const target = doc.nodes[edge.target]
      if (!target) continue
      const ok =
        target.type === 'bpmn:IntermediateCatchEvent' || target.type === 'bpmn:ReceiveTask'
      if (!ok) {
        add(
          'error',
          node.id,
          'An event-based gateway is only followed by catching intermediate events or receive tasks'
        )
        break
      }
    }
  }
}

/** Counts problems by severity -- for the display in the status bar. */
export function countBySeverity(problems: readonly Problem[]): { errors: number; warnings: number } {
  let errors = 0
  let warnings = 0
  for (const p of problems) {
    if (p.severity === 'error') errors++
    else warnings++
  }
  return { errors, warnings }
}

/** Only so the rule checks are complete in one place. */
export { poolOf }
