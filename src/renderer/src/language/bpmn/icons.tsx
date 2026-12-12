import type { ReactNode } from 'react'
import type { EventDefinition } from './rules'

/**
 * All BPMN symbols.
 *
 * Every symbol is drawn in a normalised field from -0.5 to +0.5 and scaled
 * when inserted. That way the same symbol looks identical in the event
 * circle, in the palette and in the activity corner -- mixed stroke widths
 * and sizes are the first thing that gives away a cobbled-together UI.
 *
 * `filled` tells throwing from catching events apart: the specification
 * draws throwing symbols filled, catching ones open.
 */

const stroke = {
  fill: 'none',
  stroke: 'var(--shape-stroke)',
  strokeWidth: 1.4,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  vectorEffect: 'non-scaling-stroke' as const
}

/** Closed shape: filled or outlined depending on the position. */
function solid(filled: boolean) {
  return filled
    ? { fill: 'var(--shape-stroke)', stroke: 'var(--shape-stroke)', strokeWidth: 1, strokeLinejoin: 'round' as const, vectorEffect: 'non-scaling-stroke' as const }
    : stroke
}

/** Line art on a filled ground has to use the inverse colour. */
function inverse(filled: boolean) {
  return {
    ...stroke,
    stroke: filled ? 'var(--shape-fill)' : 'var(--shape-stroke)'
  }
}

type IconFn = (filled: boolean) => ReactNode

/**
 * Gear as a closed outline with flat tooth tips.
 *
 * A hub with radial strokes reads as a sun at small sizes, not as a gear --
 * hence real teeth instead of suggested ones.
 */
function gearPath(teeth: number, outer: number, root: number, toothFraction: number): string {
  const step = (Math.PI * 2) / teeth
  const halfTooth = (step * toothFraction) / 2
  const shoulder = (step * (1 - toothFraction)) / 4
  const at = (angle: number, r: number) =>
    `${(Math.cos(angle) * r).toFixed(3)} ${(Math.sin(angle) * r).toFixed(3)}`

  const parts: string[] = []
  for (let i = 0; i < teeth; i++) {
    const c = i * step
    parts.push(`${i === 0 ? 'M' : 'L'}${at(c - halfTooth, outer)}`)
    parts.push(`L${at(c + halfTooth, outer)}`)
    parts.push(`L${at(c + halfTooth + shoulder, root)}`)
    parts.push(`L${at(c + step - halfTooth - shoulder, root)}`)
  }
  return `${parts.join(' ')} Z`
}

const GEAR = gearPath(7, 0.47, 0.32, 0.48)

const ENVELOPE: IconFn = (filled) => (
  <>
    <rect x={-0.44} y={-0.32} width={0.88} height={0.64} {...solid(filled)} />
    <path d="M-0.44 -0.32 L0 0.06 L0.44 -0.32" {...inverse(filled)} />
  </>
)

const CLOCK: IconFn = () => (
  <>
    <circle cx={0} cy={0} r={0.45} {...stroke} />
    <path d="M0 -0.28 V0 L0.2 0.13" {...stroke} />
    <path d="M0 -0.45v0.09M0 0.45v-0.09M-0.45 0h0.09M0.45 0h-0.09" {...stroke} />
  </>
)

const BOLT: IconFn = (filled) => (
  // Lightning bolt. The body needs noticeable width, otherwise it reads as a
  // zigzag line -- and filled (throwing) it could then not be told apart from
  // the open version.
  <path
    d="M0.08 -0.48 L-0.40 0.10 L-0.06 0.10 L-0.14 0.48 L0.40 -0.14 L0.02 -0.14 Z"
    {...solid(filled)}
  />
)

const CHEVRON_UP: IconFn = (filled) => (
  <path d="M0 -0.46 L0.4 0.46 L0 0.08 L-0.4 0.46 Z" {...solid(filled)} />
)

const CROSS: IconFn = (filled) => (
  <path
    d="M-0.4 -0.4 L0.4 0.4 M0.4 -0.4 L-0.4 0.4"
    {...stroke}
    strokeWidth={filled ? 3 : 1.6}
  />
)

const REWIND: IconFn = (filled) => (
  <>
    <path d="M0.02 -0.36 L-0.44 0 L0.02 0.36 Z" {...solid(filled)} />
    <path d="M0.46 -0.36 L0 0 L0.46 0.36 Z" {...solid(filled)} />
  </>
)

const RULED_PAGE: IconFn = () => (
  <>
    <rect x={-0.34} y={-0.44} width={0.68} height={0.88} {...stroke} />
    <path d="M-0.2 -0.24h0.4M-0.2 -0.06h0.4M-0.2 0.12h0.4M-0.2 0.3h0.4" {...stroke} strokeWidth={1.1} />
  </>
)

const ARROW: IconFn = (filled) => (
  <path
    d="M-0.44 -0.16 L0.04 -0.16 L0.04 -0.36 L0.44 0 L0.04 0.36 L0.04 0.16 L-0.44 0.16 Z"
    {...solid(filled)}
  />
)

const TRIANGLE_UP: IconFn = (filled) => (
  <path d="M0 -0.44 L0.44 0.34 L-0.44 0.34 Z" {...solid(filled)} />
)

const DISC: IconFn = () => (
  // Terminate is always filled -- there is no catching counterpart.
  <circle cx={0} cy={0} r={0.42} fill="var(--shape-stroke)" />
)

const PENTAGON: IconFn = (filled) => (
  <path d="M0 -0.46 L0.44 -0.14 L0.27 0.42 L-0.27 0.42 L-0.44 -0.14 Z" {...solid(filled)} />
)

const PLUS_THICK: IconFn = (filled) => (
  <path
    d="M-0.13 -0.46 H0.13 V-0.13 H0.46 V0.13 H0.13 V0.46 H-0.13 V0.13 H-0.46 V-0.13 H-0.13 Z"
    {...solid(filled)}
  />
)

const EVENT_ICONS: Partial<Record<EventDefinition, IconFn>> = {
  message: ENVELOPE,
  timer: CLOCK,
  error: BOLT,
  escalation: CHEVRON_UP,
  cancel: CROSS,
  compensate: REWIND,
  conditional: RULED_PAGE,
  link: ARROW,
  signal: TRIANGLE_UP,
  terminate: DISC,
  multiple: PENTAGON,
  parallelMultiple: PLUS_THICK
}

/**
 * Draws the symbol of an event definition, centred on the origin.
 * `size` is the edge length of the icon field.
 */
export function eventIcon(definition: EventDefinition, size: number, filled: boolean): ReactNode {
  const draw = EVENT_ICONS[definition]
  if (!draw) return null
  return <g transform={`scale(${size})`}>{draw(filled)}</g>
}

// --- Task types ------------------------------------------------------------

const TASK_ICONS: Record<string, ReactNode> = {
  'bpmn:UserTask': (
    <>
      <circle cx={0} cy={-0.18} r={0.19} {...stroke} />
      <path d="M-0.34 0.44c0-0.22 0.15-0.36 0.34-0.36s0.34 0.14 0.34 0.36" {...stroke} />
    </>
  ),
  'bpmn:ServiceTask': (
    <>
      <path d={GEAR} {...stroke} strokeWidth={1.2} />
      <circle cx={0} cy={0} r={0.13} {...stroke} strokeWidth={1.2} />
    </>
  ),
  'bpmn:SendTask': (
    <>
      <rect x={-0.44} y={-0.3} width={0.88} height={0.6} fill="var(--shape-stroke)" stroke="var(--shape-stroke)" vectorEffect="non-scaling-stroke" />
      <path d="M-0.44 -0.3 L0 0.06 L0.44 -0.3" {...stroke} stroke="var(--shape-fill)" />
    </>
  ),
  'bpmn:ReceiveTask': (
    <>
      <rect x={-0.44} y={-0.3} width={0.88} height={0.6} {...stroke} />
      <path d="M-0.44 -0.3 L0 0.06 L0.44 -0.3" {...stroke} />
    </>
  ),
  'bpmn:ManualTask': (
    // Hand: palm with three suggested fingers.
    <path
      d="M-0.44 0.12c0-0.2 0.1-0.3 0.24-0.3h0.1M-0.2 -0.18v-0.14a0.08 0.08 0 0 1 0.16 0v0.14M-0.04 -0.2v-0.18a0.08 0.08 0 0 1 0.16 0v0.18M0.12 -0.16v-0.12a0.08 0.08 0 0 1 0.16 0v0.34c0 0.22-0.14 0.36-0.36 0.36h-0.16c-0.2 0-0.3-0.12-0.3-0.28"
      {...stroke}
      strokeWidth={1.2}
    />
  ),
  'bpmn:ScriptTask': (
    <>
      <path d="M-0.16 -0.44c-0.2 0-0.24 0.14-0.14 0.28l0.3 0.4c0.1 0.14 0.06 0.2-0.14 0.2h0.3c0.2 0 0.24-0.14 0.14-0.28l-0.3-0.4c-0.1-0.14-0.06-0.2 0.14-0.2z" {...stroke} strokeWidth={1.2} />
      <path d="M-0.06 -0.28h0.22M0.02 0.04h0.22" {...stroke} strokeWidth={1.1} />
    </>
  ),
  'bpmn:BusinessRuleTask': (
    <>
      <rect x={-0.44} y={-0.34} width={0.88} height={0.68} {...stroke} />
      <path d="M-0.44 -0.1h0.88M0 -0.1v0.44" {...stroke} strokeWidth={1.1} />
    </>
  )
}

/** Symbol of the task type, top left in the activity. */
export function taskIcon(type: string, size: number): ReactNode {
  const icon = TASK_ICONS[type]
  if (!icon) return null
  return <g transform={`scale(${size})`}>{icon}</g>
}

export function hasTaskIcon(type: string): boolean {
  return type in TASK_ICONS
}

// --- Markers at the bottom of an activity ----------------------------------

export type ActivityMarker = 'subProcess' | 'loop' | 'parallel' | 'sequential' | 'compensation' | 'adHoc'

const MARKERS: Record<ActivityMarker, ReactNode> = {
  subProcess: (
    <>
      <rect x={-0.45} y={-0.45} width={0.9} height={0.9} {...stroke} strokeWidth={1.2} />
      <path d="M0 -0.26v0.52M-0.26 0h0.52" {...stroke} strokeWidth={1.2} />
    </>
  ),
  loop: (
    // Circular arrow, open at the top right, counter-clockwise. Start and end
    // lie exactly on the circle (r 0.36, at -60 and 0 degrees), otherwise the
    // arc warps; the arrowhead sits tangentially at the end and points up.
    <>
      <path d="M0.18 -0.312A0.36 0.36 0 1 0 0.36 0" {...stroke} strokeWidth={1.3} />
      <path d="M0.24 0.12 L0.36 0 L0.48 0.12" {...stroke} strokeWidth={1.3} />
    </>
  ),
  parallel: <path d="M-0.28 -0.42v0.84M0 -0.42v0.84M0.28 -0.42v0.84" {...stroke} strokeWidth={1.6} />,
  sequential: <path d="M-0.42 -0.28h0.84M-0.42 0h0.84M-0.42 0.28h0.84" {...stroke} strokeWidth={1.6} />,
  compensation: (
    <>
      <path d="M0 -0.32 L-0.42 0 L0 0.32 Z" {...stroke} strokeWidth={1.2} />
      <path d="M0.42 -0.32 L0 0 L0.42 0.32 Z" {...stroke} strokeWidth={1.2} />
    </>
  ),
  adHoc: <path d="M-0.42 0.1c0.14-0.32 0.28-0.32 0.42 0s0.28 0.32 0.42 0" {...stroke} strokeWidth={1.8} />
}

export function activityMarker(marker: ActivityMarker, size: number): ReactNode {
  return <g transform={`scale(${size})`}>{MARKERS[marker]}</g>
}

// --- Gateways --------------------------------------------------------------

export const GATEWAY_MARKERS: Record<string, (size: number) => ReactNode> = {
  // The diamond ends at |x| + |y| = 0.5 * s: diagonal strokes have to stay
  // below that (with room for the stroke width), otherwise they stick out
  // over the sides.
  'bpmn:ExclusiveGateway': (s) => (
    <path d={`M${-0.18 * s} ${-0.18 * s}L${0.18 * s} ${0.18 * s}M${0.18 * s} ${-0.18 * s}L${-0.18 * s} ${0.18 * s}`} {...stroke} strokeWidth={2.6} />
  ),
  'bpmn:InclusiveGateway': (s) => <circle cx={0} cy={0} r={0.25 * s} {...stroke} strokeWidth={2.6} />,
  'bpmn:ParallelGateway': (s) => (
    <path d={`M0 ${-0.36 * s}V${0.36 * s}M${-0.36 * s} 0H${0.36 * s}`} {...stroke} strokeWidth={2.6} />
  ),
  'bpmn:ComplexGateway': (s) => (
    <path
      d={`M0 ${-0.3 * s}V${0.3 * s}M${-0.3 * s} 0H${0.3 * s}M${-0.21 * s} ${-0.21 * s}L${0.21 * s} ${0.21 * s}M${0.21 * s} ${-0.21 * s}L${-0.21 * s} ${0.21 * s}`}
      {...stroke}
      strokeWidth={2.2}
    />
  )
}

/**
 * Event-based gateway in its three variants. The circle stays below
 * 0.354 * size, the distance of the diamond's edges from the centre.
 * The double circle stands for the non-instantiating form; the two
 * instantiating forms carry only one circle.
 */
export function eventGatewayMarker(size: number, instantiate: boolean, parallel: boolean): ReactNode {
  return (
    <>
      <circle cx={0} cy={0} r={0.3 * size} {...stroke} strokeWidth={1.3} />
      {!instantiate && <circle cx={0} cy={0} r={0.245 * size} {...stroke} strokeWidth={1.3} />}
      {parallel ? (
        <path d={`M0 ${-0.15 * size}V${0.15 * size}M${-0.15 * size} 0H${0.15 * size}`} {...stroke} strokeWidth={1.8} />
      ) : (
        <g transform={`scale(${0.36 * size})`}>{PENTAGON(false)}</g>
      )}
    </>
  )
}
