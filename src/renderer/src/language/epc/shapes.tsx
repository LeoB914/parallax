import type { ReactNode } from 'react'
import type { ModelNode } from '../../model/types'
import type { ShapeDefinition } from '../types'
import { AND, APP, EVENT, FUNCTION, INFO, OR, ORG_UNIT, PATH, XOR, linkedProcessOf } from './rules'

/**
 * The shapes of the event-driven process chain.
 *
 * Clear proof that the core really is language-neutral: there is not a
 * single reference to BPMN here, and conversely nothing had to be touched in
 * the core, the canvas or the UI.
 */

const line = {
  stroke: 'var(--shape-stroke)',
  vectorEffect: 'non-scaling-stroke' as const
}

// Exactly like the BPMN gateway markers, so operators look the same in both languages.
const token = {
  fill: 'none',
  stroke: 'var(--shape-stroke)',
  strokeWidth: 2.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  vectorEffect: 'non-scaling-stroke' as const
}

/** Hexagon with bevelled ends -- the EPC event. */
function hexagon(w: number, h: number, diagonal = Math.min(18, h / 2)): string {
  return `M${diagonal} 0 H${w - diagonal} L${w} ${h / 2} L${w - diagonal} ${h} H${diagonal} L0 ${h / 2} Z`
}

/**
 * Mark of a linked process in the bottom right corner -- a tiny event over a
 * tiny function, the way ARIS shows that a function is detailed elsewhere.
 */
function linkMark(node: ModelNode): ReactNode {
  if (linkedProcessOf(node) === '') return null
  const x = node.width - 20
  const y = node.height - 19
  return (
    <g transform={`translate(${x} ${y})`} fill="none" strokeWidth={1.1} {...line}>
      <path d="M3 0 H11 L14 3.5 L11 7 H3 L0 3.5 Z" />
      <rect x={1} y={9} width={12} height={7} rx={2} />
    </g>
  )
}

/**
 * Circle with the operator symbol. The symbols are centred and their ends stay
 * within about 0.6 r of the centre, so the round line caps stay clear of the
 * circle.
 */
function connector(symbol: (r: number) => ReactNode): ShapeDefinition['render'] {
  return (node: ModelNode) => {
    const r = Math.min(node.width, node.height) / 2
    return (
      <g transform={`translate(${node.width / 2} ${node.height / 2})`}>
        <circle cx={0} cy={0} r={r - 1} fill="var(--shape-fill)" strokeWidth={1.6} {...line} />
        {symbol(r)}
      </g>
    )
  }
}

export const SHAPES: Record<string, ShapeDefinition> = {
  [EVENT]: {
    label: 'Event',
    defaultSize: { width: 140, height: 60 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <path d={hexagon(node.width, node.height)} fill="var(--epc-event)" strokeWidth={1.6} {...line} />
    )
  },

  [FUNCTION]: {
    label: 'Function',
    defaultSize: { width: 140, height: 60 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <>
        <rect
          x={0}
          y={0}
          width={node.width}
          height={node.height}
          rx={12}
          ry={12}
          fill="var(--epc-function)"
          strokeWidth={1.6}
          {...line}
        />
        {linkMark(node)}
      </>
    )
  },

  [AND]: {
    label: 'AND connector (conjunction)',
    shortLabel: 'AND',
    defaultSize: { width: 42, height: 42 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    // Conjunction: the roof points up.
    render: connector((r) => <path d={`M${-0.5 * r} ${0.35 * r} L0 ${-0.35 * r} L${0.5 * r} ${0.35 * r}`} {...token} />)
  },

  [OR]: {
    label: 'OR connector (disjunction)',
    shortLabel: 'OR',
    defaultSize: { width: 42, height: 42 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    render: connector((r) => <path d={`M${-0.5 * r} ${-0.35 * r} L0 ${0.35 * r} L${0.5 * r} ${-0.35 * r}`} {...token} />)
  },

  [XOR]: {
    label: 'XOR connector (alternative)',
    shortLabel: 'XOR',
    defaultSize: { width: 42, height: 42 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    render: connector((r) => (
      <path
        d={`M${-0.4 * r} ${-0.4 * r} L${0.4 * r} ${0.4 * r} M${0.4 * r} ${-0.4 * r} L${-0.4 * r} ${0.4 * r}`}
        {...token}
      />
    ))
  },

  [PATH]: {
    label: 'Process interface',
    shortLabel: 'Interface',
    defaultSize: { width: 140, height: 60 },
    resizable: true,
    labelPlacement: 'inside',
    // A function in front of an event: the chain continues in another process.
    render: (node) => (
      <>
        <path
          d={hexagon(node.width, node.height)}
          fill="var(--epc-event)"
          strokeWidth={1.6}
          {...line}
        />
        <rect
          x={node.width * 0.18}
          y={node.height * 0.14}
          width={node.width * 0.64}
          height={node.height * 0.72}
          rx={8}
          ry={8}
          fill="var(--epc-function)"
          strokeWidth={1.3}
          {...line}
        />
      </>
    )
  },

  [ORG_UNIT]: {
    label: 'Organisational unit',
    shortLabel: 'Organ\u00ADisation',
    defaultSize: { width: 130, height: 46 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <>
        <rect
          x={0}
          y={0}
          width={node.width}
          height={node.height}
          rx={node.height / 2}
          ry={node.height / 2}
          fill="var(--epc-org)"
          strokeWidth={1.6}
          {...line}
        />
        {/* Vertical stroke on the left: the traditional mark of the organisational unit. */}
        <path d={`M${node.height * 0.55} 0 V${node.height}`} strokeWidth={1.4} fill="none" {...line} />
      </>
    )
  },

  [INFO]: {
    label: 'Information object',
    shortLabel: 'Information',
    defaultSize: { width: 130, height: 50 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <rect
        x={0}
        y={0}
        width={node.width}
        height={node.height}
        fill="var(--epc-info)"
        strokeWidth={1.6}
        {...line}
      />
    )
  },

  [APP]: {
    label: 'Application system',
    shortLabel: 'Application',
    defaultSize: { width: 130, height: 50 },
    resizable: true,
    labelPlacement: 'inside',
    // Rectangle with a bar at each side -- the ARIS application system type.
    render: (node) => (
      <>
        <rect
          x={0}
          y={0}
          width={node.width}
          height={node.height}
          fill="var(--epc-app)"
          strokeWidth={1.6}
          {...line}
        />
        <path d={`M8 0 V${node.height} M${node.width - 8} 0 V${node.height}`} strokeWidth={1.4} fill="none" {...line} />
      </>
    )
  }
}
