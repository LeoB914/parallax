import type { ModelDocument, ModelNode } from '../../model/types'
import type { ConnectVerdict, PaletteGroup } from '../types'
import {
  AGGREGATION,
  ASSOCIATION,
  CLASS,
  COMPOSITION,
  DEPENDENCY,
  ENUMERATION,
  GENERALIZATION,
  INTERFACE,
  NOTE,
  PACKAGE,
  REALIZATION
} from './rules'
import {
  ACTION,
  ACTOR,
  ARTIFACT,
  BAR,
  COMPONENT,
  COMPOSITE_STATE,
  DECISION,
  DEPLOYMENT_NODE,
  EXECUTION,
  FINAL_NODE,
  FLOW_FINAL,
  FRAGMENT,
  HISTORY,
  INITIAL_NODE,
  JUNCTION,
  LIFELINE,
  OBJECT,
  OBJECT_NODE,
  PORT,
  PROVIDED,
  REQUIRED,
  STATE,
  SYSTEM_BOUNDARY,
  TERMINATE,
  USE_CASE
} from './shapes-more'

/**
 * The diagram types of UML.
 *
 * UML is not a single notation but a family: fourteen diagram types with
 * partly entirely different shapes. A sequence diagram and a class diagram
 * share not a single shape -- but they do share the relationship types, the
 * validation and the folder they live in.
 *
 * That is why the type is a document property (`doc.attrs.diagram`), and
 * every type brings its own palette, its own edge types and its own
 * connection rules. New types are added as another entry in this list --
 * without a single line in the core.
 */

// --- Edge types of the other diagram types --------------------------------

export const TRANSITION = 'uml:Transition'
export const MESSAGE = 'uml:Message'
export const ASYNC_MESSAGE = 'uml:AsyncMessage'
export const REPLY = 'uml:Reply'
export const CREATE_MESSAGE = 'uml:CreateMessage'
export const DELETE_MESSAGE = 'uml:DeleteMessage'
export const INCLUDE = 'uml:Include'
export const EXTEND = 'uml:Extend'
export const CONNECTOR = 'uml:Connector'
export const DEPLOY = 'uml:Deploy'

/** All message kinds of the sequence diagram. */
export const MESSAGE_TYPES: readonly string[] = [
  MESSAGE,
  ASYNC_MESSAGE,
  REPLY,
  CREATE_MESSAGE,
  DELETE_MESSAGE
]

export interface DiagramKind {
  key: string
  label: string
  /** Short form for tabs and choice chips. */
  short: string
  /** One sentence explaining the type in the properties panel. */
  hint: string
  palette: readonly PaletteGroup[]
  /** Edge types that can be chosen in this type. */
  edgeTypes: readonly string[]
  defaultEdge: string
  flow: 'horizontal' | 'vertical'
  /**
   * Rules of the type. `null` means: no statement, the general validation
   * decides.
   */
  connect?: (source: ModelNode, target: ModelNode, edgeType: string) => ConnectVerdict | null
}

const OK: ConnectVerdict = { ok: true }
const no = (reason: string): ConnectVerdict => ({ ok: false, reason })

const CLASS_EDGES = [ASSOCIATION, AGGREGATION, COMPOSITION, GENERALIZATION, REALIZATION, DEPENDENCY]

/** Nodes allowed in every diagram. */
const NOTE_ENTRY: PaletteGroup = { title: 'Comment', types: [NOTE] }

// --- State and activity diagram -------------------------------------------

const STATE_NODES = new Set([STATE, COMPOSITE_STATE, INITIAL_NODE, FINAL_NODE, DECISION, JUNCTION, BAR, HISTORY, TERMINATE])
const ACTIVITY_NODES = new Set([ACTION, OBJECT_NODE, INITIAL_NODE, FINAL_NODE, FLOW_FINAL, DECISION, JUNCTION, BAR])

/** Shared rules of the two behaviour diagrams. */
function flowRule(allowed: ReadonlySet<string>) {
  return (source: ModelNode, target: ModelNode, edgeType: string): ConnectVerdict | null => {
    if (source.type === NOTE || target.type === NOTE) {
      return edgeType === DEPENDENCY ? OK : no('A note is attached via a dashed line')
    }
    if (edgeType !== TRANSITION) {
      return no('In this diagram transitions connect the nodes')
    }
    if (!allowed.has(source.type) || !allowed.has(target.type)) {
      return no('This element does not belong in this diagram')
    }
    // An initial node has no incoming, a final node no outgoing edge -- that is
    // the point of the two symbols.
    if (target.type === INITIAL_NODE) return no('An initial node has no incoming edge')
    if (source.type === FINAL_NODE || source.type === FLOW_FINAL) {
      return no('A final node has no outgoing edge')
    }
    if (source.type === TERMINATE) return no('Nothing follows a termination')
    return OK
  }
}

/**
 * Component and deployment diagrams are structure pictures with wide
 * freedom: almost anything may be connected to almost anything. Only what
 * would really be wrong is checked.
 */
function componentRule(allowed: ReadonlySet<string>) {
  return (source: ModelNode, target: ModelNode, edgeType: string): ConnectVerdict | null => {
    if (source.type === NOTE || target.type === NOTE) {
      return edgeType === DEPENDENCY ? OK : no('A note is attached via a dashed line')
    }
    if (!allowed.has(source.type) || !allowed.has(target.type)) {
      return no('This element does not belong in this diagram')
    }
    if (source.id === target.id) return no('An element is not connected to itself')
    if (edgeType === REALIZATION && target.type !== INTERFACE && target.type !== PROVIDED) {
      return no('A realisation leads to an interface')
    }
    return OK
  }
}

const BUILDING_BLOCKS = new Set([COMPONENT, PORT, ARTIFACT, PROVIDED, REQUIRED, INTERFACE])
const DEPLOYMENT = new Set([DEPLOYMENT_NODE, ARTIFACT, COMPONENT])

// --- Sequence diagram ------------------------------------------------------

const SEQUENCE_NODES = new Set([LIFELINE, EXECUTION, FRAGMENT])

export const KINDS: readonly DiagramKind[] = [
  {
    key: 'class',
    short: 'Class',
    label: 'Class diagram',
    hint: 'Classes, interfaces and their relationships — the structural view.',
    palette: [
      { title: 'Classifiers', types: [CLASS, INTERFACE, ENUMERATION] },
      { title: 'Structure', types: [PACKAGE, NOTE] }
    ],
    edgeTypes: CLASS_EDGES,
    defaultEdge: ASSOCIATION,
    flow: 'horizontal'
  },

  {
    key: 'object',
    short: 'Object',
    label: 'Object diagram',
    hint: 'A snapshot: named instances with concrete values. Names are underlined.',
    palette: [{ title: 'Instances', types: [OBJECT] }, NOTE_ENTRY],
    edgeTypes: [ASSOCIATION, AGGREGATION, COMPOSITION, DEPENDENCY],
    defaultEdge: ASSOCIATION,
    flow: 'horizontal',
    connect: (source, target, edgeType) => {
      if (source.type === NOTE || target.type === NOTE) {
        return edgeType === DEPENDENCY ? OK : no('A note is attached via a dashed line')
      }
      if (edgeType === GENERALIZATION || edgeType === REALIZATION) {
        return no('Generalisation exists between classes, not between objects')
      }
      return OK
    }
  },

  {
    key: 'usecase',
    short: 'Use case',
    label: 'Use case diagram',
    hint: 'Who uses the system for what? Actors outside, use cases inside the system boundary.',
    palette: [
      { title: 'Use case', types: [ACTOR, USE_CASE, SYSTEM_BOUNDARY] },
      NOTE_ENTRY
    ],
    edgeTypes: [ASSOCIATION, INCLUDE, EXTEND, GENERALIZATION, DEPENDENCY],
    defaultEdge: ASSOCIATION,
    flow: 'horizontal',
    connect: (source, target, edgeType) => {
      if (source.type === NOTE || target.type === NOTE) {
        return edgeType === DEPENDENCY ? OK : no('A note is attached via a dashed line')
      }
      switch (edgeType) {
        case ASSOCIATION: {
          const pair = [source.type, target.type]
          if (!pair.includes(ACTOR) || !pair.includes(USE_CASE)) {
            return no('An association connects an actor with a use case')
          }
          return OK
        }
        case INCLUDE:
        case EXTEND: {
          if (source.type !== USE_CASE || target.type !== USE_CASE) {
            return no('«include» and «extend» exist between two use cases')
          }
          if (source.id === target.id) return no('A use case does not refer to itself')
          return OK
        }
        case GENERALIZATION: {
          if (source.type !== target.type) {
            return no('Generalisation exists between elements of the same kind')
          }
          if (source.type !== ACTOR && source.type !== USE_CASE) {
            return no('Generalisation exists between actors or between use cases')
          }
          return OK
        }
        default:
          return OK
      }
    }
  },

  {
    key: 'sequence',
    short: 'Sequence',
    label: 'Sequence diagram',
    hint: 'The order in time: messages run horizontally, time runs downwards.',
    palette: [
      { title: 'Sequence', types: [LIFELINE, EXECUTION, FRAGMENT] },
      NOTE_ENTRY
    ],
    edgeTypes: MESSAGE_TYPES,
    defaultEdge: MESSAGE,
    flow: 'horizontal',
    connect: (source, target, edgeType) => {
      if (source.type === NOTE || target.type === NOTE) {
        return edgeType === DEPENDENCY ? OK : no('A note is attached via a dashed line')
      }
      if (!MESSAGE_TYPES.includes(edgeType)) {
        return no('In a sequence diagram messages are exchanged')
      }
      if (!SEQUENCE_NODES.has(source.type) || !SEQUENCE_NODES.has(target.type)) {
        return no('This element does not belong in a sequence diagram')
      }
      if (source.type === FRAGMENT || target.type === FRAGMENT) {
        return no('A combined fragment encloses messages, it does not receive any')
      }
      // A message to itself is allowed -- the self-call.
      if (edgeType === CREATE_MESSAGE && source.id === target.id) {
        return no('An object does not create itself')
      }
      return OK
    }
  },

  {
    key: 'state',
    short: 'State',
    label: 'State diagram',
    hint: 'States of an object and the events that move it on. Label: trigger [guard] / effect.',
    palette: [
      { title: 'States', types: [STATE, COMPOSITE_STATE, HISTORY] },
      { title: 'Control', types: [INITIAL_NODE, FINAL_NODE, DECISION, JUNCTION, BAR, TERMINATE] },
      NOTE_ENTRY
    ],
    edgeTypes: [TRANSITION],
    defaultEdge: TRANSITION,
    flow: 'vertical',
    connect: flowRule(STATE_NODES)
  },

  {
    key: 'activity',
    short: 'Activity',
    label: 'Activity diagram',
    hint: 'The flow of actions with decisions, forks and joins.',
    palette: [
      { title: 'Actions', types: [ACTION, OBJECT_NODE] },
      { title: 'Control', types: [INITIAL_NODE, FINAL_NODE, FLOW_FINAL, DECISION, JUNCTION, BAR] },
      NOTE_ENTRY
    ],
    edgeTypes: [TRANSITION],
    defaultEdge: TRANSITION,
    flow: 'vertical',
    connect: flowRule(ACTIVITY_NODES)
  },

  {
    key: 'component',
    short: 'Component',
    label: 'Component diagram',
    hint: 'Building blocks of the software and their interfaces — ball provided, socket required.',
    palette: [
      { title: 'Building blocks', types: [COMPONENT, PORT, ARTIFACT] },
      { title: 'Interfaces', types: [PROVIDED, REQUIRED, INTERFACE] },
      NOTE_ENTRY
    ],
    edgeTypes: [CONNECTOR, REALIZATION, DEPENDENCY, ASSOCIATION],
    defaultEdge: CONNECTOR,
    flow: 'horizontal',
    connect: componentRule(BUILDING_BLOCKS)
  },

  {
    key: 'deployment',
    short: 'Deployment',
    label: 'Deployment diagram',
    hint: 'Which software runs on which hardware? Nodes as cuboids, artifacts inside.',
    palette: [
      { title: 'Deployment', types: [DEPLOYMENT_NODE, ARTIFACT, COMPONENT] },
      NOTE_ENTRY
    ],
    edgeTypes: [CONNECTOR, DEPLOY, DEPENDENCY, ASSOCIATION],
    defaultEdge: CONNECTOR,
    flow: 'horizontal',
    connect: componentRule(DEPLOYMENT)
  }
]

/** The type of a document; without a value the class diagram. */
export function kindOf(doc: ModelDocument): DiagramKind {
  const key = doc.attrs?.['diagram']
  return KINDS.find((k) => k.key === key) ?? KINDS[0]!
}

/** All node types that may appear in a type. */
export function nodeTypesOf(kind: DiagramKind): ReadonlySet<string> {
  return new Set(kind.palette.flatMap((g) => [...g.types]))
}
