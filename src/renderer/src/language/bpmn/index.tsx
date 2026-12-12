import type { LanguagePack, PaletteVariant } from '../types'
import { SHAPES } from './shapes'
import { renderBpmnProperties } from './properties'
import {
  EVENT_DEFINITION_LABELS,
  type EventPosition,
  canConnect,
  definitionsFor,
  inferEdgeType,
  isActivity
} from './rules'
import { validate } from './validate'

/**
 * The BPMN 2.0 language pack.
 *
 * Scope: process and collaboration diagrams according to the Descriptive and
 * Analytic conformance classes of the specification -- all 63 event
 * representations, all eight task types, all markers, all gateways, pools
 * and lanes, data elements and artefacts.
 *
 * Not included: choreography and conversation diagrams. Those are
 * notations of their own with their own shapes; they come as a separate
 * stage.
 */

const DEFAULT_NAMES: Record<string, string> = {
  'bpmn:Task': 'Task',
  'bpmn:UserTask': 'User task',
  'bpmn:ServiceTask': 'Service task',
  'bpmn:SendTask': 'Send message',
  'bpmn:ReceiveTask': 'Receive message',
  'bpmn:ManualTask': 'Manual task',
  'bpmn:ScriptTask': 'Script',
  'bpmn:BusinessRuleTask': 'Business rule',
  'bpmn:SubProcess': 'Subprocess',
  'bpmn:Transaction': 'Transaction',
  'bpmn:AdHocSubProcess': 'Ad-hoc subprocess',
  'bpmn:CallActivity': 'Call activity',
  'bpmn:Participant': 'Participant',
  'bpmn:Lane': 'Lane',
  'bpmn:DataObjectReference': 'Data object',
  'bpmn:DataStoreReference': 'Data store',
  'bpmn:DataInput': 'Input',
  'bpmn:DataOutput': 'Output',
  'bpmn:Group': 'Group',
  'bpmn:TextAnnotation': 'Annotation'
}

/** Which position does a palette type belong to in its basic form? */
const POSITION_OF_TYPE: Record<string, EventPosition> = {
  'bpmn:StartEvent': 'start',
  'bpmn:IntermediateCatchEvent': 'intermediateCatch',
  'bpmn:IntermediateThrowEvent': 'intermediateThrow',
  'bpmn:BoundaryEvent': 'boundaryInterrupting',
  'bpmn:EndEvent': 'end'
}

function variantsOf(type: string): readonly PaletteVariant[] {
  const position = POSITION_OF_TYPE[type]
  if (!position) return []

  const build = (p: EventPosition, group?: string, extra: Record<string, unknown> = {}) =>
    definitionsFor(p).map((definition) => ({
      key: `${definition}:${group ?? ''}`,
      label: EVENT_DEFINITION_LABELS[definition],
      attrs: { eventDefinition: definition, ...extra },
      ...(group ? { group } : {})
    }))

  // Boundary events exist in both variants -- the distinction matters and
  // should not be hidden behind a switch.
  if (type === 'bpmn:BoundaryEvent') {
    return [
      ...build('boundaryInterrupting', 'Interrupting', { isInterrupting: true }),
      ...build('boundaryNonInterrupting', 'Non-interrupting', { isInterrupting: false })
    ]
  }
  return build(position)
}

export const bpmnPack: LanguagePack = {
  id: 'bpmn',
  shapes: SHAPES,
  edges: {
    'bpmn:SequenceFlow': { label: 'Sequence flow', marker: 'sequence' },
    'bpmn:MessageFlow': {
      label: 'Message flow',
      marker: 'message',
      startMarker: 'message-start',
      dashed: true
    },
    'bpmn:Association': { label: 'Association', marker: 'association', dotted: true },
    'bpmn:DataAssociation': { label: 'Data association', marker: 'association', dotted: true }
  },
  defaultEdgeType: 'bpmn:SequenceFlow',
  flowDirection: 'horizontal',
  paletteGroups: [
    {
      title: 'Events',
      types: [
        'bpmn:StartEvent',
        'bpmn:IntermediateCatchEvent',
        'bpmn:IntermediateThrowEvent',
        'bpmn:BoundaryEvent',
        'bpmn:EndEvent'
      ]
    },
    {
      title: 'Tasks',
      types: [
        'bpmn:Task',
        'bpmn:UserTask',
        'bpmn:ServiceTask',
        'bpmn:SendTask',
        'bpmn:ReceiveTask',
        'bpmn:ManualTask',
        'bpmn:ScriptTask',
        'bpmn:BusinessRuleTask'
      ]
    },
    {
      title: 'Subprocesses',
      types: ['bpmn:SubProcess', 'bpmn:Transaction', 'bpmn:AdHocSubProcess', 'bpmn:CallActivity']
    },
    {
      title: 'Gateways',
      types: [
        'bpmn:ExclusiveGateway',
        'bpmn:InclusiveGateway',
        'bpmn:ParallelGateway',
        'bpmn:ComplexGateway',
        'bpmn:EventBasedGateway'
      ]
    },
    { title: 'Swimlanes', types: ['bpmn:Participant', 'bpmn:Lane'] },
    {
      title: 'Data',
      types: [
        'bpmn:DataObjectReference',
        'bpmn:DataStoreReference',
        'bpmn:DataInput',
        'bpmn:DataOutput'
      ]
    },
    { title: 'Artifacts', types: ['bpmn:Group', 'bpmn:TextAnnotation'] }
  ],
  canConnect,
  inferEdgeType,
  // A subprocess only contains elements while it is expanded -- when
  // collapsed its inside is precisely not visible.
  isContainer: (node) =>
    node.type === 'bpmn:Participant' ||
    node.type === 'bpmn:Lane' ||
    (['bpmn:SubProcess', 'bpmn:Transaction', 'bpmn:AdHocSubProcess'].includes(node.type) &&
      node.attrs['isExpanded'] === true),
  canAttach: (host, childType) => childType === 'bpmn:BoundaryEvent' && isActivity(host.type),
  isBackdrop: (type) => type === 'bpmn:Participant' || type === 'bpmn:Lane' || type === 'bpmn:Group',
  defaultName: (type) => DEFAULT_NAMES[type] ?? '',
  variantsOf,
  validate,
  renderProperties: renderBpmnProperties
}
