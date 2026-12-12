import type { ReactNode } from 'react'
import type { ModelDocument, ModelNode } from '../../model/types'
import type { ShapeDefinition } from '../types'
import { type ActivityMarker, activityMarker, eventGatewayMarker, eventIcon, GATEWAY_MARKERS, taskIcon } from './icons'
import {
  GATEWAY_TYPES,
  SUBPROCESS_TYPES,
  TASK_TYPES,
  definitionOf,
  eventPositionOf,
  isCatching
} from './rules'

/**
 * The shapes of BPMN 2.0.
 *
 * Generated rather than enumerated: an event arises from ring style, symbol,
 * fill and stroke style, an activity type from frame, corner symbol and
 * marker strip. The roughly 110 representations of the specification are
 * the result of these combinations -- drawing them one by one would not only
 * be a lot of work but also wrong: see docs/bpmn-2.0-elements.md.
 */

const EVENT = 36
const ACTIVITY = { width: 100, height: 80 }

const shell = {
  fill: 'var(--shape-fill)',
  stroke: 'var(--shape-stroke)',
  vectorEffect: 'non-scaling-stroke' as const
}

const outline = { ...shell, fill: 'none' }

// --- Events ----------------------------------------------------------------

interface Ring {
  r: number
  width: number
}

/** Ring style per event class -- the border weight carries the meaning. */
function ringsFor(type: string): Ring[] {
  switch (type) {
    case 'bpmn:EndEvent':
      return [{ r: 0.47, width: 3.6 }]
    case 'bpmn:IntermediateCatchEvent':
    case 'bpmn:IntermediateThrowEvent':
    case 'bpmn:BoundaryEvent':
      return [
        { r: 0.5, width: 1.5 },
        { r: 0.42, width: 1.5 }
      ]
    default:
      return [{ r: 0.5, width: 1.6 }]
  }
}

function renderEvent(node: ModelNode, doc: ModelDocument): ReactNode {
  const size = Math.min(node.width, node.height)
  const cx = node.width / 2
  const cy = node.height / 2
  const position = eventPositionOf(doc, node) ?? 'start'
  const definition = definitionOf(node)
  // Throwing events carry filled symbols, catching ones open symbols.
  const filled = !isCatching(position)
  // Non-interrupting events get a dashed border.
  const dashed = position === 'boundaryNonInterrupting' || position === 'eventSubStartNonInterrupting'
  const rings = ringsFor(node.type)

  return (
    <g transform={`translate(${cx} ${cy})`}>
      {rings.map((ring, i) => (
        <circle
          key={i}
          cx={0}
          cy={0}
          r={ring.r * size}
          {...shell}
          fill={i === 0 ? shell.fill : 'none'}
          strokeWidth={ring.width}
          strokeDasharray={dashed ? '5 3' : undefined}
        />
      ))}
      {eventIcon(definition, size * 0.55, filled)}
    </g>
  )
}

// --- Activities ------------------------------------------------------------

/** Which markers does this activity carry? Follows from type and attributes. */
function markersFor(node: ModelNode): ActivityMarker[] {
  const markers: ActivityMarker[] = []
  const expanded = node.attrs['isExpanded'] === true

  if (node.type === 'bpmn:AdHocSubProcess') markers.push('adHoc')
  if (SUBPROCESS_TYPES.includes(node.type as never) && node.type !== 'bpmn:CallActivity' && !expanded) {
    markers.push('subProcess')
  }
  if (node.type === 'bpmn:CallActivity' && !expanded) markers.push('subProcess')

  switch (node.attrs['loop']) {
    case 'standard':
      markers.push('loop')
      break
    case 'parallel':
      markers.push('parallel')
      break
    case 'sequential':
      markers.push('sequential')
      break
  }

  if (node.attrs['isForCompensation'] === true) markers.push('compensation')
  return markers
}

function renderActivity(node: ModelNode, doc: ModelDocument): ReactNode {
  const isCall = node.type === 'bpmn:CallActivity'
  const isTransaction = node.type === 'bpmn:Transaction'
  // Event subprocess: dotted border, without a type of its own in the specification.
  const isEventSub = node.type === 'bpmn:SubProcess' && node.attrs['triggeredByEvent'] === true
  const markers = markersFor(node)
  const markerSize = 14
  const gap = 4
  const totalWidth = markers.length * markerSize + (markers.length - 1) * gap

  return (
    <>
      <rect
        x={0}
        y={0}
        width={node.width}
        height={node.height}
        rx={10}
        ry={10}
        {...shell}
        strokeWidth={isCall ? 4 : 1.6}
        strokeDasharray={isEventSub ? '4 3' : undefined}
      />
      {/* Transaction: double border */}
      {isTransaction && (
        <rect x={4} y={4} width={node.width - 8} height={node.height - 8} rx={7} ry={7} {...outline} strokeWidth={1.4} />
      )}

      {/* Symbol of the task type, top left */}
      <g transform="translate(15 15)">{taskIcon(node.type, 15)}</g>

      {/* Marker row, bottom centre */}
      {markers.map((marker, i) => (
        <g
          key={marker}
          transform={`translate(${node.width / 2 - totalWidth / 2 + i * (markerSize + gap) + markerSize / 2} ${node.height - 14})`}
        >
          {activityMarker(marker, markerSize)}
        </g>
      ))}
    </>
  )
}

/**
 * Activity for the palette: flat frame, type symbol large in the centre.
 * Only used there -- on the canvas the shape according to the specification
 * still applies.
 */
function activityPalette(type: string, marker?: ActivityMarker): (box: number) => ReactNode {
  const thick = type === 'bpmn:CallActivity'
  return (box) => {
    const h = box * 0.68
    const y = (box - h) / 2
    return (
      <>
        <rect x={1} y={y} width={box - 2} height={h} rx={5} ry={5} {...shell} strokeWidth={thick ? 3 : 1.4} />
        {type === 'bpmn:Transaction' && (
          <rect x={4} y={y + 3} width={box - 8} height={h - 6} rx={3} ry={3} {...outline} strokeWidth={1.1} />
        )}
        <g transform={`translate(${box / 2} ${box / 2})`}>
          {marker ? activityMarker(marker, box * 0.4) : taskIcon(type, box * 0.44)}
        </g>
      </>
    )
  }
}

// --- Gateways --------------------------------------------------------------

function renderGateway(node: ModelNode, doc: ModelDocument): ReactNode {
  const w = node.width
  const h = node.height
  const size = Math.min(w, h)
  const marker =
    node.type === 'bpmn:EventBasedGateway'
      ? eventGatewayMarker(size, node.attrs['instantiate'] === true, node.attrs['eventGatewayType'] === 'parallel')
      : GATEWAY_MARKERS[node.type]?.(size)

  return (
    <>
      <path d={`M${w / 2} 0 L${w} ${h / 2} L${w / 2} ${h} L0 ${h / 2} Z`} {...shell} strokeWidth={1.6} />
      <g transform={`translate(${w / 2} ${h / 2})`}>{marker}</g>
    </>
  )
}

// --- Data ------------------------------------------------------------------

function renderDataObject(node: ModelNode): ReactNode {
  const w = node.width
  const h = node.height
  const fold = Math.min(14, w * 0.3)
  const isInput = node.type === 'bpmn:DataInput'
  const isOutput = node.type === 'bpmn:DataOutput'
  const arrow = 'M2 3 L8 3 L8 0 L13 5 L8 10 L8 7 L2 7 Z'

  return (
    <>
      <path
        d={`M0 0 H${w - fold} L${w} ${fold} V${h} H0 Z M${w - fold} 0 V${fold} H${w}`}
        {...shell}
        strokeWidth={1.5}
      />
      {(isInput || isOutput) && (
        <g transform="translate(5 5)">
          <path
            d={arrow}
            fill={isOutput ? 'var(--shape-stroke)' : 'none'}
            stroke="var(--shape-stroke)"
            strokeWidth={1.2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      )}
      {node.attrs['isCollection'] === true && (
        <path
          d={`M${w / 2 - 5} ${h - 12} v9 M${w / 2} ${h - 12} v9 M${w / 2 + 5} ${h - 12} v9`}
          stroke="var(--shape-stroke)"
          strokeWidth={1.6}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </>
  )
}

function renderDataStore(node: ModelNode): ReactNode {
  const w = node.width
  const h = node.height
  const ry = Math.min(8, h * 0.16)
  return (
    <>
      <path
        d={`M0 ${ry} A${w / 2} ${ry} 0 0 1 ${w} ${ry} V${h - ry} A${w / 2} ${ry} 0 0 1 0 ${h - ry} Z`}
        {...shell}
        strokeWidth={1.5}
      />
      <path
        d={`M0 ${ry} A${w / 2} ${ry} 0 0 0 ${w} ${ry} M0 ${ry * 2.2} A${w / 2} ${ry} 0 0 0 ${w} ${ry * 2.2}`}
        {...outline}
        strokeWidth={1.2}
      />
    </>
  )
}

// --- Lanes -----------------------------------------------------------------

const BAND = 30

function renderPoolLike(node: ModelNode, isPool: boolean): ReactNode {
  const w = node.width
  const h = node.height
  const name = typeof node.attrs['name'] === 'string' ? (node.attrs['name'] as string) : ''
  return (
    <>
      <rect x={0} y={0} width={w} height={h} {...shell} strokeWidth={isPool ? 1.8 : 1.2} />
      <path d={`M${BAND} 0 V${h}`} {...outline} strokeWidth={isPool ? 1.8 : 1.2} />
      {/* The name stands vertically in the header band -- as the specification prescribes. */}
      {name && (
        <text
          className="canvas__label"
          transform={`translate(${BAND / 2} ${h / 2}) rotate(-90)`}
          textAnchor="middle"
          fontSize={12}
        >
          {name}
        </text>
      )}
    </>
  )
}

// --- Artifacts -------------------------------------------------------------

function renderGroup(node: ModelNode): ReactNode {
  return (
    <rect
      x={0}
      y={0}
      width={node.width}
      height={node.height}
      rx={10}
      ry={10}
      fill="none"
      stroke="var(--shape-stroke)"
      strokeWidth={1.4}
      strokeDasharray="10 4 2 4"
      vectorEffect="non-scaling-stroke"
    />
  )
}

function renderAnnotation(node: ModelNode): ReactNode {
  return (
    <path
      d={`M10 0 H0 V${node.height} H10`}
      fill="none"
      stroke="var(--shape-stroke)"
      strokeWidth={1.6}
      vectorEffect="non-scaling-stroke"
    />
  )
}

// --- Assembly --------------------------------------------------------------

const EVENT_LABELS: Record<string, [full: string, short: string]> = {
  'bpmn:StartEvent': ['Start event', 'Start'],
  'bpmn:IntermediateCatchEvent': ['Intermediate event, catching', 'Catching'],
  'bpmn:IntermediateThrowEvent': ['Intermediate event, throwing', 'Throwing'],
  'bpmn:BoundaryEvent': ['Boundary event', 'Boundary'],
  'bpmn:EndEvent': ['End event', 'End']
}

const TASK_LABELS: Record<string, [full: string, short: string]> = {
  'bpmn:Task': ['Task', 'Task'],
  'bpmn:UserTask': ['User task', 'User'],
  'bpmn:ServiceTask': ['Service task', 'Service'],
  'bpmn:SendTask': ['Send task', 'Send'],
  'bpmn:ReceiveTask': ['Receive task', 'Receive'],
  'bpmn:ManualTask': ['Manual task', 'Manual'],
  'bpmn:ScriptTask': ['Script task', 'Script'],
  'bpmn:BusinessRuleTask': ['Business rule task', 'Rule']
}

const SUBPROCESS_LABELS: Record<string, [full: string, short: string]> = {
  'bpmn:SubProcess': ['Subprocess', 'Sub\u00ADprocess'],
  'bpmn:Transaction': ['Transaction', 'Trans\u00ADaction'],
  'bpmn:AdHocSubProcess': ['Ad-hoc subprocess', 'Ad hoc'],
  'bpmn:CallActivity': ['Call activity', 'Call']
}

const GATEWAY_LABELS: Record<string, [full: string, short: string]> = {
  'bpmn:ExclusiveGateway': ['Exclusive gateway (XOR)', 'XOR'],
  'bpmn:InclusiveGateway': ['Inclusive gateway (OR)', 'OR'],
  'bpmn:ParallelGateway': ['Parallel gateway (AND)', 'AND'],
  'bpmn:ComplexGateway': ['Complex gateway', 'Complex'],
  'bpmn:EventBasedGateway': ['Event-based gateway', 'Event']
}

export const SHAPES: Record<string, ShapeDefinition> = {}

for (const [type, [label, shortLabel]] of Object.entries(EVENT_LABELS)) {
  SHAPES[type] = {
    label,
    shortLabel,
    defaultSize: { width: EVENT, height: EVENT },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    defaultAttrs: { eventDefinition: 'none' },
    render: renderEvent
  }
}

for (const type of TASK_TYPES) {
  SHAPES[type] = {
    label: TASK_LABELS[type]?.[0] ?? type,
    shortLabel: TASK_LABELS[type]?.[1] ?? type,
    paletteRender: activityPalette(type),
    defaultSize: ACTIVITY,
    resizable: true,
    labelPlacement: 'inside',
    defaultAttrs: { loop: 'none' },
    render: renderActivity
  }
}

const SUBPROCESS_MARKERS: Record<string, ActivityMarker | undefined> = {
  'bpmn:SubProcess': 'subProcess',
  'bpmn:Transaction': 'subProcess',
  'bpmn:AdHocSubProcess': 'adHoc',
  // The called process carries no symbol but a thick border.
  'bpmn:CallActivity': undefined
}

for (const type of SUBPROCESS_TYPES) {
  SHAPES[type] = {
    label: SUBPROCESS_LABELS[type]?.[0] ?? type,
    shortLabel: SUBPROCESS_LABELS[type]?.[1] ?? type,
    paletteRender: activityPalette(type, SUBPROCESS_MARKERS[type]),
    defaultSize: { width: 140, height: 100 },
    resizable: true,
    labelPlacement: 'inside',
    defaultAttrs: { loop: 'none', isExpanded: false },
    render: renderActivity
  }
}

for (const type of GATEWAY_TYPES) {
  SHAPES[type] = {
    label: GATEWAY_LABELS[type]?.[0] ?? type,
    shortLabel: GATEWAY_LABELS[type]?.[1] ?? type,
    defaultSize: { width: 50, height: 50 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    render: renderGateway
  }
}

SHAPES['bpmn:DataObjectReference'] = {
  label: 'Data object',
  shortLabel: 'Data',
  defaultSize: { width: 36, height: 50 },
  resizable: true,
  labelPlacement: 'below',
  render: renderDataObject
}
SHAPES['bpmn:DataInput'] = {
  label: 'Data input',
  defaultSize: { width: 36, height: 50 },
  resizable: true,
  labelPlacement: 'below',
  render: renderDataObject
}
SHAPES['bpmn:DataOutput'] = {
  label: 'Data output',
  defaultSize: { width: 36, height: 50 },
  resizable: true,
  labelPlacement: 'below',
  render: renderDataObject
}
SHAPES['bpmn:DataStoreReference'] = {
  label: 'Data store',
  shortLabel: 'Store',
  defaultSize: { width: 50, height: 50 },
  resizable: true,
  labelPlacement: 'below',
  render: renderDataStore
}

SHAPES['bpmn:Participant'] = {
  label: 'Pool (participant)',
  shortLabel: 'Pool',
  defaultSize: { width: 600, height: 200 },
  resizable: true,
  labelPlacement: 'none',
  render: (node) => renderPoolLike(node, true)
}
SHAPES['bpmn:Lane'] = {
  label: 'Lane',
  defaultSize: { width: 570, height: 100 },
  resizable: true,
  labelPlacement: 'none',
  render: (node) => renderPoolLike(node, false)
}

SHAPES['bpmn:Group'] = {
  label: 'Group',
  defaultSize: { width: 220, height: 160 },
  resizable: true,
  labelPlacement: 'below',
  render: renderGroup
}
SHAPES['bpmn:TextAnnotation'] = {
  label: 'Annotation',
  defaultSize: { width: 130, height: 44 },
  resizable: true,
  labelPlacement: 'inside',
  render: renderAnnotation
}
