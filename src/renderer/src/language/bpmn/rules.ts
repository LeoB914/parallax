import type { ModelDocument, ModelNode, NodeId } from '../../model/types'

/**
 * The semantics of BPMN 2.0 as executable code.
 *
 * Based on docs/bpmn-2.0-elements.md. What is a table there is a data
 * structure here -- so it can be checked instead of only read.
 */

// --- Element types ---------------------------------------------------------

export const EVENT_TYPES = [
  'bpmn:StartEvent',
  'bpmn:IntermediateCatchEvent',
  'bpmn:IntermediateThrowEvent',
  'bpmn:BoundaryEvent',
  'bpmn:EndEvent'
] as const

export const TASK_TYPES = [
  'bpmn:Task',
  'bpmn:UserTask',
  'bpmn:ServiceTask',
  'bpmn:SendTask',
  'bpmn:ReceiveTask',
  'bpmn:ManualTask',
  'bpmn:ScriptTask',
  'bpmn:BusinessRuleTask'
] as const

export const SUBPROCESS_TYPES = [
  'bpmn:SubProcess',
  'bpmn:Transaction',
  'bpmn:AdHocSubProcess',
  'bpmn:CallActivity'
] as const

export const GATEWAY_TYPES = [
  'bpmn:ExclusiveGateway',
  'bpmn:InclusiveGateway',
  'bpmn:ParallelGateway',
  'bpmn:ComplexGateway',
  'bpmn:EventBasedGateway'
] as const

export const DATA_TYPES = [
  'bpmn:DataObjectReference',
  'bpmn:DataStoreReference',
  'bpmn:DataInput',
  'bpmn:DataOutput'
] as const

export const ARTIFACT_TYPES = ['bpmn:Group', 'bpmn:TextAnnotation'] as const
export const LANE_TYPES = ['bpmn:Participant', 'bpmn:Lane'] as const

const set = (types: readonly string[]) => new Set<string>(types)

const EVENTS = set(EVENT_TYPES)
const TASKS = set(TASK_TYPES)
const SUBPROCESSES = set(SUBPROCESS_TYPES)
const GATEWAYS = set(GATEWAY_TYPES)
const DATA = set(DATA_TYPES)
const ARTIFACTS = set(ARTIFACT_TYPES)
const LANES = set(LANE_TYPES)

export const isEvent = (type: string) => EVENTS.has(type)
export const isTask = (type: string) => TASKS.has(type)
export const isSubProcess = (type: string) => SUBPROCESSES.has(type)
export const isActivity = (type: string) => TASKS.has(type) || SUBPROCESSES.has(type)
export const isGateway = (type: string) => GATEWAYS.has(type)
export const isData = (type: string) => DATA.has(type)
export const isArtifact = (type: string) => ARTIFACTS.has(type)
export const isLane = (type: string) => LANES.has(type)
/** Everything that is part of the control flow. */
export const isFlowNode = (type: string) => isEvent(type) || isActivity(type) || isGateway(type)

// --- Events ----------------------------------------------------------------

export const EVENT_DEFINITIONS = [
  'none',
  'message',
  'timer',
  'error',
  'escalation',
  'cancel',
  'compensate',
  'conditional',
  'link',
  'signal',
  'terminate',
  'multiple',
  'parallelMultiple'
] as const

export type EventDefinition = (typeof EVENT_DEFINITIONS)[number]

export const EVENT_DEFINITION_LABELS: Record<EventDefinition, string> = {
  none: 'None',
  message: 'Message',
  timer: 'Timer',
  error: 'Error',
  escalation: 'Escalation',
  cancel: 'Cancel',
  compensate: 'Compensation',
  conditional: 'Conditional',
  link: 'Link',
  signal: 'Signal',
  terminate: 'Terminate',
  multiple: 'Multiple',
  parallelMultiple: 'Parallel multiple'
}

/** Position of an event -- decides which definitions are allowed. */
export type EventPosition =
  | 'start'
  | 'eventSubStartInterrupting'
  | 'eventSubStartNonInterrupting'
  | 'intermediateCatch'
  | 'boundaryInterrupting'
  | 'boundaryNonInterrupting'
  | 'intermediateThrow'
  | 'end'

export const EVENT_POSITION_LABELS: Record<EventPosition, string> = {
  start: 'Start',
  eventSubStartInterrupting: 'Start in event subprocess (interrupting)',
  eventSubStartNonInterrupting: 'Start in event subprocess (non-interrupting)',
  intermediateCatch: 'Intermediate event (catching)',
  boundaryInterrupting: 'Boundary event (interrupting)',
  boundaryNonInterrupting: 'Boundary event (non-interrupting)',
  intermediateThrow: 'Intermediate event (throwing)',
  end: 'End'
}

const ALL_POSITIONS: readonly EventPosition[] = [
  'start',
  'eventSubStartInterrupting',
  'eventSubStartNonInterrupting',
  'intermediateCatch',
  'boundaryInterrupting',
  'boundaryNonInterrupting',
  'intermediateThrow',
  'end'
]

/** All catching positions -- symbols appear unfilled there. */
const CATCHING: readonly EventPosition[] = [
  'start',
  'eventSubStartInterrupting',
  'eventSubStartNonInterrupting',
  'intermediateCatch',
  'boundaryInterrupting',
  'boundaryNonInterrupting'
]

/**
 * The validity matrix from section 1 of the element catalogue.
 * Sum of the entries: 63 valid event representations.
 */
export const EVENT_MATRIX: Record<EventDefinition, readonly EventPosition[]> = {
  none: ['start', 'intermediateThrow', 'end'],
  message: ALL_POSITIONS,
  timer: [
    'start',
    'eventSubStartInterrupting',
    'eventSubStartNonInterrupting',
    'intermediateCatch',
    'boundaryInterrupting',
    'boundaryNonInterrupting'
  ],
  error: ['eventSubStartInterrupting', 'boundaryInterrupting', 'end'],
  escalation: [
    'eventSubStartInterrupting',
    'eventSubStartNonInterrupting',
    'boundaryInterrupting',
    'boundaryNonInterrupting',
    'intermediateThrow',
    'end'
  ],
  // Cancel only on or inside a transaction -- checked additionally.
  cancel: ['boundaryInterrupting', 'end'],
  compensate: ['eventSubStartInterrupting', 'boundaryInterrupting', 'intermediateThrow', 'end'],
  conditional: [
    'start',
    'eventSubStartInterrupting',
    'eventSubStartNonInterrupting',
    'intermediateCatch',
    'boundaryInterrupting',
    'boundaryNonInterrupting'
  ],
  link: ['intermediateCatch', 'intermediateThrow'],
  signal: ALL_POSITIONS,
  terminate: ['end'],
  multiple: ALL_POSITIONS,
  parallelMultiple: [
    'start',
    'eventSubStartInterrupting',
    'eventSubStartNonInterrupting',
    'intermediateCatch',
    'boundaryInterrupting',
    'boundaryNonInterrupting'
  ]
}

export function isDefinitionAllowed(definition: EventDefinition, position: EventPosition): boolean {
  return EVENT_MATRIX[definition].includes(position)
}

export function definitionsFor(position: EventPosition): EventDefinition[] {
  return EVENT_DEFINITIONS.filter((d) => isDefinitionAllowed(d, position))
}

export function isCatching(position: EventPosition): boolean {
  return CATCHING.includes(position)
}

/** Event subprocess: `SubProcess` with `triggeredByEvent` set. */
export function isEventSubProcess(node: ModelNode | undefined): boolean {
  return node?.type === 'bpmn:SubProcess' && node.attrs['triggeredByEvent'] === true
}

/**
 * Determines the position of an event from type, attributes and
 * surroundings. A start event means something different in an event
 * subprocess than at the top level -- so the type alone is not enough.
 */
export function eventPositionOf(doc: ModelDocument, node: ModelNode): EventPosition | null {
  switch (node.type) {
    case 'bpmn:StartEvent': {
      const parent = node.parent ? doc.nodes[node.parent] : undefined
      if (!isEventSubProcess(parent)) return 'start'
      return node.attrs['isInterrupting'] === false
        ? 'eventSubStartNonInterrupting'
        : 'eventSubStartInterrupting'
    }
    case 'bpmn:IntermediateCatchEvent':
      return 'intermediateCatch'
    case 'bpmn:IntermediateThrowEvent':
      return 'intermediateThrow'
    case 'bpmn:BoundaryEvent':
      return node.attrs['isInterrupting'] === false ? 'boundaryNonInterrupting' : 'boundaryInterrupting'
    case 'bpmn:EndEvent':
      return 'end'
    default:
      return null
  }
}

export function definitionOf(node: ModelNode): EventDefinition {
  const value = node.attrs['eventDefinition']
  return typeof value === 'string' && (EVENT_DEFINITIONS as readonly string[]).includes(value)
    ? (value as EventDefinition)
    : 'none'
}

// --- Membership -----------------------------------------------------------

/** The pool an element lies in -- or null at the top level. */
export function poolOf(doc: ModelDocument, id: NodeId): NodeId | null {
  let cursor: NodeId | null = id
  const seen = new Set<NodeId>()
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    const node: ModelNode | undefined = doc.nodes[cursor]
    if (!node) return null
    if (node.type === 'bpmn:Participant') return node.id
    cursor = node.parent
  }
  return null
}

// --- Connection rules ------------------------------------------------------

export interface ConnectVerdict {
  ok: boolean
  /** Reason for the refusal, in the language of the UI. */
  reason?: string
}

const OK: ConnectVerdict = { ok: true }
const no = (reason: string): ConnectVerdict => ({ ok: false, reason })

/**
 * May a sequence flow run from `source` to `target`?
 *
 * The rules come from section 4 of the element catalogue. The most
 * important one: a sequence flow never crosses a pool boundary.
 */
export function canConnectSequenceFlow(
  doc: ModelDocument,
  source: ModelNode,
  target: ModelNode
): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  if (!isFlowNode(source.type)) return no('Only events, activities and gateways are part of the control flow')
  if (!isFlowNode(target.type)) return no('Only events, activities and gateways are part of the control flow')
  if (source.type === 'bpmn:EndEvent') return no('An end event has no outgoing sequence flow')
  if (target.type === 'bpmn:StartEvent') return no('A start event has no incoming sequence flow')
  if (target.type === 'bpmn:BoundaryEvent') return no('A boundary event is attached, not connected')
  if (poolOf(doc, source.id) !== poolOf(doc, target.id)) {
    return no('A sequence flow must not cross a pool boundary — use a message flow for that')
  }
  return OK
}

/** Message flows run exclusively between different pools. */
export function canConnectMessageFlow(
  doc: ModelDocument,
  source: ModelNode,
  target: ModelNode
): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  const allowed = (n: ModelNode) =>
    n.type === 'bpmn:Participant' || isActivity(n.type) || isEvent(n.type)
  if (!allowed(source) || !allowed(target)) {
    return no('Message flows connect pools, activities and events')
  }
  const a = source.type === 'bpmn:Participant' ? source.id : poolOf(doc, source.id)
  const b = target.type === 'bpmn:Participant' ? target.id : poolOf(doc, target.id)
  if (a === null || b === null) return no('Message flows require pools')
  if (a === b) return no('A message flow only runs between different pools')
  return OK
}

/** Associations attach notes and groups to any element. */
export function canConnectAssociation(
  _doc: ModelDocument,
  source: ModelNode,
  target: ModelNode
): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  if (!isArtifact(source.type) && !isArtifact(target.type)) {
    return no('An association connects an annotation or group with an element')
  }
  return OK
}

/** Data associations connect data elements with activities and events. */
export function canConnectDataAssociation(
  _doc: ModelDocument,
  source: ModelNode,
  target: ModelNode
): ConnectVerdict {
  if (source.id === target.id) return no('An element cannot be connected to itself')
  const dataSide = isData(source.type) !== isData(target.type)
  const flowSide = isActivity(source.type) || isEvent(source.type) || isActivity(target.type) || isEvent(target.type)
  if (!dataSide || !flowSide) {
    return no('A data association connects a data element with an activity or an event')
  }
  return OK
}

export const EDGE_TYPES = [
  'bpmn:SequenceFlow',
  'bpmn:MessageFlow',
  'bpmn:Association',
  'bpmn:DataAssociation'
] as const

export type BpmnEdgeType = (typeof EDGE_TYPES)[number]

export function canConnect(
  doc: ModelDocument,
  source: ModelNode,
  target: ModelNode,
  edgeType: string
): ConnectVerdict {
  switch (edgeType) {
    case 'bpmn:MessageFlow':
      return canConnectMessageFlow(doc, source, target)
    case 'bpmn:Association':
      return canConnectAssociation(doc, source, target)
    case 'bpmn:DataAssociation':
      return canConnectDataAssociation(doc, source, target)
    default:
      return canConnectSequenceFlow(doc, source, target)
  }
}

/**
 * Picks the matching connection type automatically while dragging.
 * The user should not have to look for a tool first when the type already
 * follows unambiguously from both ends.
 */
export function inferEdgeType(doc: ModelDocument, source: ModelNode, target: ModelNode): BpmnEdgeType {
  if (isArtifact(source.type) || isArtifact(target.type)) return 'bpmn:Association'
  if (isData(source.type) || isData(target.type)) return 'bpmn:DataAssociation'
  if (poolOf(doc, source.id) !== poolOf(doc, target.id)) return 'bpmn:MessageFlow'
  return 'bpmn:SequenceFlow'
}
