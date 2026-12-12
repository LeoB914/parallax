import type { ReactNode } from 'react'
import type { ModelNode } from '../../model/types'
import type { ShapeDefinition } from '../types'
import { AND, EVENT, FUNCTION, INFO, OR, ORG_UNIT, PATH, XOR } from './rules'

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

const token = {
  fill: 'none',
  stroke: 'var(--shape-stroke)',
  strokeWidth: 2.2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  vectorEffect: 'non-scaling-stroke' as const
}

/** Hexagon with bevelled ends -- the EPC event. */
function hexagon(w: number, h: number, diagonal = Math.min(18, h / 2)): string {
  return `M${diagonal} 0 H${w - diagonal} L${w} ${h / 2} L${w - diagonal} ${h} H${diagonal} L0 ${h / 2} Z`
}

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
    render: connector((r) => <path d={`M${-0.42 * r * 2} ${0.26 * r * 2} L0 ${-0.3 * r * 2} L${0.42 * r * 2} ${0.26 * r * 2}`} {...token} />)
  },

  [OR]: {
    label: 'OR connector (disjunction)',
    shortLabel: 'OR',
    defaultSize: { width: 42, height: 42 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    render: connector((r) => <path d={`M${-0.42 * r * 2} ${-0.26 * r * 2} L0 ${0.3 * r * 2} L${0.42 * r * 2} ${-0.26 * r * 2}`} {...token} />)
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
        d={`M${-0.32 * r * 2} ${-0.32 * r * 2} L${0.32 * r * 2} ${0.32 * r * 2} M${0.32 * r * 2} ${-0.32 * r * 2} L${-0.32 * r * 2} ${0.32 * r * 2}`}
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
    // Event shape with a rectangle in front: refers to another process.
    render: (node) => (
      <>
        <path
          d={hexagon(node.width, node.height)}
          fill="var(--epc-event)"
          strokeWidth={1.6}
          {...line}
        />
        <rect
          x={node.width * 0.24}
          y={node.height * 0.3}
          width={node.width * 0.52}
          height={node.height * 0.4}
          fill="var(--shape-fill)"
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
  }
}
