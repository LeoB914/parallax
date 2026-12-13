import type { ModelDocument, ModelNode } from '../../model/types'
import type { ConnectVerdict, Problem } from '../types'

/**
 * The semantics of the event-driven process chain.
 *
 * The rules follow the flat EPC schema of Nüttgens/Rump (2002) as made
 * precise by Mendling/Nüttgens ("EPC Modelling based on Implicit Arc Types",
 * 2003). The load-bearing statements:
 *
 *  1. Events and functions alternate -- also across chains of connectors.
 *     A connector after an event leads to functions, one after a function
 *     leads to events.
 *  2. An event cannot make a decision: no splitting OR or XOR may follow an
 *     event, again also across connectors.
 *  3. Branching happens only in connectors. Functions have exactly one
 *     incoming and one outgoing flow, events at most one of each; a
 *     connector either splits (1:n) or joins (n:1).
 *  4. A process interface stands at the start or end of the chain and links
 *     it to another process.
 */

export const EVENT = 'epc:Event'
export const FUNCTION = 'epc:Function'
export const AND = 'epc:AndConnector'
export const OR = 'epc:OrConnector'
export const XOR = 'epc:XorConnector'
export const PATH = 'epc:ProcessPath'
export const ORG_UNIT = 'epc:OrganisationUnit'
export const INFO = 'epc:InformationObject'
export const APP = 'epc:ApplicationSystem'

export const CONTROL_FLOW = 'epc:ControlFlow'
export const INFORMATION_FLOW = 'epc:InformationFlow'
export const ORG_ASSIGNMENT = 'epc:OrganisationAssignment'
export const APP_ASSIGNMENT = 'epc:ApplicationAssignment'

/** Attribute naming the process a function is detailed in or a process interface leads to. */
export const LINKED_PROCESS = 'linkedProcess'

const CONNECTORS = new Set([AND, OR, XOR])
/** What is part of the control flow. */
const CONTROL_NODES = new Set([EVENT, FUNCTION, PATH, ...CONNECTORS])
/** What is assigned to functions beside the control flow. */
const RESOURCES = new Set([ORG_UNIT, INFO, APP])

export const isConnector = (type: string) => CONNECTORS.has(type)
export const isDeciding = (type: string) => type === OR || type === XOR
export const isControlNode = (type: string) => CONTROL_NODES.has(type)
/** A process interface takes the place of a function in the alternation. */
const isFunctionLike = (type: string) => type === FUNCTION || type === PATH

export const CONNECTOR_LABELS: Record<string, string> = {
  [AND]: 'AND',
  [OR]: 'OR',
  [XOR]: 'XOR'
}

export function linkedProcessOf(node: ModelNode): string {
  const value = node.attrs[LINKED_PROCESS]
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Follows the control flow from `start` through connectors only.
 *
 * `border` holds the first non-connector elements reached -- the "non-connector
 * ancestor/descendant border" of the formal definition. A non-connector start
 * is its own border. `loops` says whether the walk came back to `start`.
 */
function walk(
  doc: ModelDocument,
  start: ModelNode,
  direction: 'back' | 'forward'
): { border: ModelNode[]; loops: boolean } {
  if (!isConnector(start.type)) return { border: [start], loops: false }
  const border: ModelNode[] = []
  const seen = new Set<string>()
  const queue = [start.id]
  let loops = false
  while (queue.length > 0) {
    const id = queue.pop()!
    for (const edge of Object.values(doc.edges)) {
      if (edge.type !== CONTROL_FLOW) continue
      const [from, to] = direction === 'forward' ? [edge.source, edge.target] : [edge.target, edge.source]
      if (from !== id) continue
      if (to === start.id) loops = true
      if (seen.has(to)) continue
      seen.add(to)
      const next = doc.nodes[to]
      if (!next) continue
      if (isConnector(next.type)) queue.push(to)
      else border.push(next)
    }
  }
  return { border, loops }
}

const OK: ConnectVerdict = { ok: true }
const no = (reason: string): ConnectVerdict => ({ ok: false, reason })

/**
 * Control flow: events and functions alternate. Connectors sit in between and
 * do not count -- so the check looks through them to the next event or
 * function on either side.
 */
export function canConnectControlFlow(doc: ModelDocument, source: ModelNode, target: ModelNode): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  if (!isControlNode(source.type) || !isControlNode(target.type)) {
    return no('Only events, functions, connectors and process interfaces are part of the control flow')
  }
  const before = walk(doc, source, 'back').border
  const after = walk(doc, target, 'forward').border
  const across = isConnector(source.type) || isConnector(target.type) ? ', also across connectors' : ''
  if (before.some((n) => n.type === EVENT) && after.some((n) => n.type === EVENT)) {
    return no(`An event is not followed by another event${across} — a function belongs in between`)
  }
  const fnBefore = before.filter((n) => isFunctionLike(n.type))
  const fnAfter = after.filter((n) => isFunctionLike(n.type))
  if (fnBefore.length > 0 && fnAfter.length > 0) {
    if ([...fnBefore, ...fnAfter].some((n) => n.type === PATH)) {
      return no(`A process interface is linked to the chain through an event${across}`)
    }
    return no(`A function is not followed by another function${across} — an event belongs in between`)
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

/** Application systems support functions. */
export function canConnectAppAssignment(source: ModelNode, target: ModelNode): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  const pair = new Set([source.type, target.type])
  if (pair.has(APP) && pair.has(FUNCTION)) return OK
  return no('An application assignment connects an application system with a function')
}

export function canConnect(
  doc: ModelDocument,
  source: ModelNode,
  target: ModelNode,
  edgeType: string
): ConnectVerdict {
  switch (edgeType) {
    case INFORMATION_FLOW:
      return canConnectInformationFlow(source, target)
    case ORG_ASSIGNMENT:
      return canConnectOrgAssignment(source, target)
    case APP_ASSIGNMENT:
      return canConnectAppAssignment(source, target)
    default:
      return canConnectControlFlow(doc, source, target)
  }
}

/** The type of connection follows from both ends. */
export function inferEdgeType(_doc: ModelDocument, source: ModelNode, target: ModelNode): string {
  const pair = new Set([source.type, target.type])
  if (pair.has(INFO)) return INFORMATION_FLOW
  if (pair.has(ORG_UNIT)) return ORG_ASSIGNMENT
  if (pair.has(APP)) return APP_ASSIGNMENT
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

  // A simple, antisymmetric graph: one flow per pair, and only in one direction.
  const pairs = new Set<string>()
  for (const id of doc.edgeOrder) {
    const edge = doc.edges[id]
    if (!edge || edge.type !== CONTROL_FLOW) continue
    degreeOf(edge.source).outgoing += 1
    degreeOf(edge.target).incoming += 1
    const key = `${edge.source}>${edge.target}`
    if (pairs.has(key)) add('error', edge.id, 'The two elements are already connected by a control flow')
    else if (pairs.has(`${edge.target}>${edge.source}`)) {
      add('error', edge.id, 'Two elements are connected in both directions — a loop needs an event and a function')
    }
    pairs.add(key)
  }

  const controlNodes = doc.nodeOrder.map((id) => doc.nodes[id]).filter((n): n is ModelNode => !!n && isControlNode(n.type))

  for (const node of controlNodes) {
    const g = degreeOf(node.id)

    if (isConnector(node.type)) {
      if (g.incoming === 0 || g.outgoing === 0) {
        add('error', node.id, 'A connector needs incoming and outgoing control flow')
      } else if (g.incoming > 1 && g.outgoing > 1) {
        add('error', node.id, 'A connector either splits or joins, not both at once')
      } else if (g.incoming === 1 && g.outgoing === 1) {
        add('error', node.id, 'A connector with one incoming and one outgoing flow neither splits nor joins')
      }

      const { border, loops } = walk(doc, node, 'back')
      // The load-bearing rule: events make no decisions.
      if (isDeciding(node.type) && g.outgoing > 1 && border.some((n) => n.type === EVENT)) {
        add(
          'error',
          node.id,
          `An event must not be followed by a splitting ${CONNECTOR_LABELS[node.type]} connector — an event makes no decision`
        )
      }
      if (loops) add('error', node.id, 'The connector lies on a loop of connectors only — a loop needs an event or a function')
      continue
    }

    if (node.type === EVENT) {
      if (g.incoming > 1) add('error', node.id, 'An event has at most one incoming control flow — join with a connector')
      if (g.outgoing > 1) add('error', node.id, 'An event has at most one outgoing control flow — split with a connector')
      continue
    }

    if (node.type === FUNCTION) {
      if (g.incoming === 0) add('error', node.id, 'No incoming control flow — an event-driven process chain starts with an event')
      if (g.outgoing === 0) add('error', node.id, 'No outgoing control flow — an event-driven process chain ends with an event')
      if (g.incoming > 1) add('error', node.id, 'A function has exactly one incoming control flow — join with a connector')
      if (g.outgoing > 1) add('error', node.id, 'A function has exactly one outgoing control flow — split with a connector')
      continue
    }

    // Process interface
    if (g.incoming + g.outgoing !== 1) {
      add('error', node.id, 'A process interface stands at the start or end of the chain and has exactly one control flow')
    }
    if (linkedProcessOf(node) === '') {
      add('warning', node.id, 'The process interface does not name the process it leads to')
    }
  }

  if (controlNodes.length > 0) {
    const isBoundary = (n: ModelNode) => n.type === EVENT || n.type === PATH
    if (!controlNodes.some((n) => isBoundary(n) && degreeOf(n.id).incoming === 0)) {
      add('error', controlNodes[0]!.id, 'The process chain has no start event')
    }
    if (!controlNodes.some((n) => isBoundary(n) && degreeOf(n.id).outgoing === 0)) {
      add('error', controlNodes[0]!.id, 'The process chain has no end event')
    }
  }

  // An EPC is one coherent graph. Everything outside the largest part is reported.
  const parts = components(doc, controlNodes)
  if (parts.length > 1) {
    const largest = parts.reduce((a, b) => (b.length > a.length ? b : a))
    for (const part of parts) {
      if (part === largest) continue
      for (const id of part) add('warning', id, 'Not connected to the rest of the process chain')
    }
  }

  const assigned = new Set<string>()
  for (const edge of Object.values(doc.edges)) {
    if (edge.type === CONTROL_FLOW) continue
    assigned.add(edge.source)
    assigned.add(edge.target)
  }
  for (const node of Object.values(doc.nodes)) {
    if (RESOURCES.has(node.type) && !assigned.has(node.id)) add('warning', node.id, 'Not assigned to a function')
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

/** Connected parts of the control flow, ignoring direction. */
function components(doc: ModelDocument, nodes: readonly ModelNode[]): string[][] {
  const neighbours = new Map<string, string[]>(nodes.map((n) => [n.id, []]))
  for (const edge of Object.values(doc.edges)) {
    if (edge.type !== CONTROL_FLOW) continue
    neighbours.get(edge.source)?.push(edge.target)
    neighbours.get(edge.target)?.push(edge.source)
  }
  const seen = new Set<string>()
  const parts: string[][] = []
  for (const node of nodes) {
    if (seen.has(node.id)) continue
    const part: string[] = []
    const stack = [node.id]
    seen.add(node.id)
    while (stack.length > 0) {
      const id = stack.pop()!
      part.push(id)
      for (const next of neighbours.get(id) ?? []) {
        if (neighbours.has(next) && !seen.has(next)) {
          seen.add(next)
          stack.push(next)
        }
      }
    }
    parts.push(part)
  }
  return parts
}
