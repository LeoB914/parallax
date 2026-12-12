import type { ModelDocument, ModelNode } from '../../model/types'
import type { ConnectVerdict, Problem } from '../types'

/**
 * The semantics of the event-driven process chain.
 *
 * EPC is small in scope but strict in its rules -- which is exactly what a
 * tool can be measured by. The two load-bearing statements:
 *
 *  1. Events and functions alternate. Two events in a row are just as
 *     invalid as two functions.
 *  2. An event cannot make a decision. An event must therefore not be
 *     followed by a splitting OR or XOR connector -- events happen, they do
 *     not choose.
 */

export const EVENT = 'epc:Event'
export const FUNCTION = 'epc:Function'
export const AND = 'epc:AndConnector'
export const OR = 'epc:OrConnector'
export const XOR = 'epc:XorConnector'
export const PATH = 'epc:ProcessPath'
export const ORG_UNIT = 'epc:OrganisationUnit'
export const INFO = 'epc:InformationObject'

export const CONTROL_FLOW = 'epc:ControlFlow'
export const INFORMATION_FLOW = 'epc:InformationFlow'
export const ORG_ASSIGNMENT = 'epc:OrganisationAssignment'

const CONNECTORS = new Set([AND, OR, XOR])
/** What is part of the control flow. */
const CONTROL_NODES = new Set([EVENT, FUNCTION, PATH, ...CONNECTORS])

export const isConnector = (type: string) => CONNECTORS.has(type)
export const isDeciding = (type: string) => type === OR || type === XOR
export const isControlNode = (type: string) => CONTROL_NODES.has(type)

export const CONNECTOR_LABELS: Record<string, string> = {
  [AND]: 'AND',
  [OR]: 'OR',
  [XOR]: 'XOR'
}

const OK: ConnectVerdict = { ok: true }
const no = (reason: string): ConnectVerdict => ({ ok: false, reason })

/**
 * Control flow: events and functions alternate, connectors sit in between
 * and do not count for the alternation.
 */
export function canConnectControlFlow(source: ModelNode, target: ModelNode): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  if (!isControlNode(source.type) || !isControlNode(target.type)) {
    return no('Only events, functions, connectors and process interfaces are part of the control flow')
  }
  if (source.type === EVENT && target.type === EVENT) {
    return no('An event is not followed by another event — a function belongs in between')
  }
  if (source.type === FUNCTION && target.type === FUNCTION) {
    return no('A function is not followed by another function — an event belongs in between')
  }
  return OK
}

/** Information objects are attached to functions. */
export function canConnectInformationFlow(source: ModelNode, target: ModelNode): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  const pair = new Set([source.type, target.type])
  if (pair.has(INFO) && pair.has(FUNCTION)) return OK
  return no('An information flow connects an information object with a function')
}

/** Organisational units are assigned to functions. */
export function canConnectOrgAssignment(source: ModelNode, target: ModelNode): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  const pair = new Set([source.type, target.type])
  if (pair.has(ORG_UNIT) && pair.has(FUNCTION)) return OK
  return no('An organisation assignment connects an organisational unit with a function')
}

export function canConnect(
  _doc: ModelDocument,
  source: ModelNode,
  target: ModelNode,
  edgeType: string
): ConnectVerdict {
  switch (edgeType) {
    case INFORMATION_FLOW:
      return canConnectInformationFlow(source, target)
    case ORG_ASSIGNMENT:
      return canConnectOrgAssignment(source, target)
    default:
      return canConnectControlFlow(source, target)
  }
}

/** The type of connection follows from both ends. */
export function inferEdgeType(_doc: ModelDocument, source: ModelNode, target: ModelNode): string {
  const pair = new Set([source.type, target.type])
  if (pair.has(INFO)) return INFORMATION_FLOW
  if (pair.has(ORG_UNIT)) return ORG_ASSIGNMENT
  return CONTROL_FLOW
}

// --- Model validation-------------------------------------------------------

interface Degree {
  incoming: number
  outgoing: number
}

export function validate(doc: ModelDocument): Problem[] {
  const problems: Problem[] = []
  const add = (severity: 'error' | 'warning', elementId: string, message: string) =>
    problems.push({ severity, elementId, message })

  const degree = new Map<string, Degree>()
  const degreeOf = (id: string): Degree => {
    let g = degree.get(id)
    if (!g) {
      g = { incoming: 0, outgoing: 0 }
      degree.set(id, g)
    }
    return g
  }

  for (const edge of Object.values(doc.edges)) {
    if (edge.type !== CONTROL_FLOW) continue
    degreeOf(edge.source).outgoing += 1
    degreeOf(edge.target).incoming += 1
  }

  const controlNodes = Object.values(doc.nodes).filter((n) => isControlNode(n.type))

  for (const node of controlNodes) {
    const g = degreeOf(node.id)

    if (isConnector(node.type)) {
      // A connector splits or joins -- never both.
      if (g.incoming > 1 && g.outgoing > 1) {
        add('error', node.id, 'A connector either splits or joins, not both at once')
      }
      if (g.incoming + g.outgoing < 3) {
        add('warning', node.id, 'A connector with fewer than three connections does not branch')
      }

      // The load-bearing rule: events make no decisions.
      if (isDeciding(node.type) && g.outgoing > 1) {
        for (const edge of Object.values(doc.edges)) {
          if (edge.type !== CONTROL_FLOW || edge.target !== node.id) continue
          if (doc.nodes[edge.source]?.type === EVENT) {
            add(
              'error',
              node.id,
              `An event must not be followed by a splitting ${CONNECTOR_LABELS[node.type]} connector — an event makes no decision`
            )
            break
          }
        }
      }
      continue
    }

    if (node.type === EVENT) {
      // Start events have no input, end events no output -- both are allowed, but
      // being completely unconnected is not.
      if (g.incoming === 0 && g.outgoing === 0) {
        add('warning', node.id, 'The event is not part of the control flow')
      }
      continue
    }

    if (node.type === FUNCTION || node.type === PATH) {
      if (g.incoming === 0) add('warning', node.id, 'No incoming control flow — the element cannot be reached')
      if (g.outgoing === 0) add('warning', node.id, 'No outgoing control flow — the path ends here without an event')
    }
  }

  // An EPC starts and ends with events.
  if (controlNodes.length > 0) {
    const sources = controlNodes.filter((n) => degreeOf(n.id).incoming === 0)
    const sinks = controlNodes.filter((n) => degreeOf(n.id).outgoing === 0)
    for (const n of sources) {
      if (n.type !== EVENT && degreeOf(n.id).outgoing > 0) {
        add('error', n.id, 'An event-driven process chain starts with an event')
      }
    }
    for (const n of sinks) {
      if (n.type !== EVENT && degreeOf(n.id).incoming > 0) {
        add('error', n.id, 'An event-driven process chain ends with an event')
      }
    }
  }

  // Check connections against the rules -- applies to imported models too.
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
