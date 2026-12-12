import type { ReactNode } from 'react'

import type { ShapeDefinition } from '../types'
import { lines } from './rules'

/**
 * The shapes of the other UML diagram types: state, activity, use case,
 * sequence, component, deployment.
 *
 * The geometry follows the specification: initial state as a filled circle,
 * final state as a circle around a filled circle, decision as a diamond,
 * junction as a small black dot, fork and join as a short thick bar, history
 * as a circle with H or H*, termination as a cross.
 */

const line = {
  fill: 'var(--shape-fill)',
  stroke: 'var(--shape-stroke)',
  vectorEffect: 'non-scaling-stroke' as const
}
const borderOnly = { ...line, fill: 'none' }
const filled = { fill: 'var(--shape-stroke)', stroke: 'none' }

const FONT = 11.5

function text(content: string, x: number, y: number, extra: Record<string, unknown> = {}): ReactNode {
  return (
    <text className="canvas__label" x={x} y={y} textAnchor="middle" fontSize={FONT} {...extra}>
      {content}
    </text>
  )
}

// --- Shared nodes of state and activity diagrams ---------------------------

export const INITIAL_NODE = 'uml:InitialNode'
export const FINAL_NODE = 'uml:FinalNode'
export const DECISION = 'uml:Decision'
export const BAR = 'uml:Bar'
export const JUNCTION = 'uml:Junction'

// --- State diagram ------------------------------------------------------------

export const STATE = 'uml:State'
export const COMPOSITE_STATE = 'uml:CompositeState'
export const HISTORY = 'uml:History'
export const TERMINATE = 'uml:Terminate'

// --- Activity diagram -----------------------------------------------------

export const ACTION = 'uml:Action'
export const FLOW_FINAL = 'uml:FlowFinal'
export const OBJECT_NODE = 'uml:ObjectNode'

// --- Use case diagram ------------------------------------------------------

export const ACTOR = 'uml:Actor'
export const USE_CASE = 'uml:UseCase'
export const SYSTEM_BOUNDARY = 'uml:SystemBoundary'

// --- Sequence diagram ------------------------------------------------------

export const LIFELINE = 'uml:Lifeline'
export const EXECUTION = 'uml:Execution'
export const FRAGMENT = 'uml:Fragment'

// --- Structure -------------------------------------------------------------

export const OBJECT = 'uml:Object'
export const COMPONENT = 'uml:Component'
export const PORT = 'uml:Port'
export const PROVIDED = 'uml:ProvidedInterface'
export const REQUIRED = 'uml:RequiredInterface'
export const DEPLOYMENT_NODE = 'uml:DeploymentNode'
export const ARTIFACT = 'uml:Artifact'

/** Head height of the lifeline -- the dashed line starts below it. */
export const LIFELINE_HEAD = 44

export const MORE_SHAPES: Record<string, ShapeDefinition> = {
  [INITIAL_NODE]: {
    label: 'Initial node',
    shortLabel: 'Start',
    defaultSize: { width: 26, height: 26 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    render: (node) => <circle cx={node.width / 2} cy={node.height / 2} r={node.width / 2 - 1} {...filled} />
  },

  [FINAL_NODE]: {
    label: 'Final node',
    shortLabel: 'End',
    defaultSize: { width: 30, height: 30 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    // Circle around a filled circle.
    render: (node) => {
      const r = node.width / 2
      return (
        <g transform={`translate(${r} ${r})`}>
          <circle cx={0} cy={0} r={r - 1} strokeWidth={1.6} {...borderOnly} />
          <circle cx={0} cy={0} r={r * 0.55} {...filled} />
        </g>
      )
    }
  },

  [FLOW_FINAL]: {
    label: 'Flow final',
    defaultSize: { width: 30, height: 30 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    render: (node) => {
      const r = node.width / 2
      const a = r * 0.5
      return (
        <g transform={`translate(${r} ${r})`}>
          <circle cx={0} cy={0} r={r - 1} strokeWidth={1.6} {...borderOnly} />
          <path d={`M${-a} ${-a} L${a} ${a} M${a} ${-a} L${-a} ${a}`} stroke="var(--shape-stroke)" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        </g>
      )
    }
  },

  [DECISION]: {
    label: 'Decision / merge',
    shortLabel: 'Choice',
    defaultSize: { width: 46, height: 46 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    render: (node) => (
      <path
        d={`M${node.width / 2} 0 L${node.width} ${node.height / 2} L${node.width / 2} ${node.height} L0 ${node.height / 2} Z`}
        strokeWidth={1.6}
        {...line}
      />
    )
  },

  [JUNCTION]: {
    label: 'Junction',
    defaultSize: { width: 18, height: 18 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    render: (node) => <circle cx={node.width / 2} cy={node.height / 2} r={node.width / 2 - 1} {...filled} />
  },

  [BAR]: {
    label: 'Fork / join',
    shortLabel: 'Fork',
    defaultSize: { width: 130, height: 10 },
    resizable: true,
    labelPlacement: 'below',
    // Short thick bar; upright when it is drawn narrower than it is tall.
    render: (node) => <rect x={0} y={0} width={node.width} height={node.height} rx={2} {...filled} />
  },

  [STATE]: {
    label: 'State',
    defaultSize: { width: 170, height: 70 },
    resizable: true,
    labelPlacement: 'none',
    defaultAttrs: { activities: '' },
    render: (node) => {
      const name = typeof node.attrs['name'] === 'string' ? (node.attrs['name'] as string) : ''
      const behaviours = lines(node, 'activities')
      const head = behaviours.length > 0 ? 26 : node.height
      return (
        <>
          <rect x={0} y={0} width={node.width} height={node.height} rx={12} ry={12} strokeWidth={1.6} {...line} />
          {behaviours.length > 0 && (
            <path d={`M0 ${head} H${node.width}`} stroke="var(--shape-stroke)" strokeWidth={1.2} fill="none" vectorEffect="non-scaling-stroke" />
          )}
          {text(name, node.width / 2, behaviours.length > 0 ? head / 2 + 1 : node.height / 2, { fontWeight: 600 })}
          {/* entry/do/exit are separate lines in the second compartment. */}
          {behaviours.map((z, i) => (
            <text key={i} className="canvas__label" x={9} y={head + 15 + i * 15} textAnchor="start" fontSize={FONT}>
              {z}
            </text>
          ))}
        </>
      )
    }
  },

  [COMPOSITE_STATE]: {
    label: 'Composite state',
    shortLabel: 'Join',
    defaultSize: { width: 320, height: 200 },
    resizable: true,
    labelPlacement: 'none',
    render: (node) => {
      const name = typeof node.attrs['name'] === 'string' ? (node.attrs['name'] as string) : ''
      return (
        <>
          <rect x={0} y={0} width={node.width} height={node.height} rx={14} ry={14} strokeWidth={1.6} {...line} />
          <path d={`M0 26 H${node.width}`} stroke="var(--shape-stroke)" strokeWidth={1.2} fill="none" vectorEffect="non-scaling-stroke" />
          {text(name, node.width / 2, 14, { fontWeight: 600 })}
        </>
      )
    }
  },

  [HISTORY]: {
    label: 'History',
    defaultSize: { width: 30, height: 30 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    defaultAttrs: { deep: false },
    render: (node) => {
      const r = node.width / 2
      return (
        <g transform={`translate(${r} ${r})`}>
          <circle cx={0} cy={0} r={r - 1} strokeWidth={1.5} {...line} />
          {text(node.attrs['deep'] === true ? 'H*' : 'H', 0, 1, { fontWeight: 600, fontSize: r * 0.95 })}
        </g>
      )
    }
  },

  [TERMINATE]: {
    label: 'Terminate',
    shortLabel: 'Cancel',
    defaultSize: { width: 28, height: 28 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    // A plain cross -- the state machine ceases to exist here.
    render: (node) => (
      <path
        d={`M2 2 L${node.width - 2} ${node.height - 2} M${node.width - 2} 2 L2 ${node.height - 2}`}
        stroke="var(--shape-stroke)"
        strokeWidth={2.4}
        vectorEffect="non-scaling-stroke"
      />
    )
  },

  [ACTION]: {
    label: 'Action',
    defaultSize: { width: 160, height: 62 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <rect x={0} y={0} width={node.width} height={node.height} rx={14} ry={14} strokeWidth={1.6} {...line} />
    )
  },

  [OBJECT_NODE]: {
    label: 'Object node',
    shortLabel: 'Object',
    defaultSize: { width: 150, height: 54 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => <rect x={0} y={0} width={node.width} height={node.height} strokeWidth={1.6} {...line} />
  },

  [ACTOR]: {
    label: 'Actor',
    defaultSize: { width: 56, height: 80 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    // Stick figure: head, body, arms, legs.
    render: (node) => {
      const w = node.width
      const h = node.height
      const head = h * 0.17
      return (
        <g stroke="var(--shape-stroke)" strokeWidth={1.6} fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round">
          <circle cx={w / 2} cy={head} r={head} />
          <path
            d={`M${w / 2} ${head * 2} V${h * 0.6}
                M${w * 0.12} ${h * 0.38} H${w * 0.88}
                M${w / 2} ${h * 0.6} L${w * 0.16} ${h * 0.97}
                M${w / 2} ${h * 0.6} L${w * 0.84} ${h * 0.97}`}
          />
        </g>
      )
    }
  },

  [USE_CASE]: {
    label: 'Use case',
    shortLabel: 'Use case',
    defaultSize: { width: 176, height: 76 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <ellipse cx={node.width / 2} cy={node.height / 2} rx={node.width / 2 - 1} ry={node.height / 2 - 1} strokeWidth={1.6} {...line} />
    )
  },

  [SYSTEM_BOUNDARY]: {
    label: 'System boundary',
    shortLabel: 'System',
    defaultSize: { width: 420, height: 300 },
    resizable: true,
    labelPlacement: 'none',
    render: (node) => {
      const name = typeof node.attrs['name'] === 'string' ? (node.attrs['name'] as string) : ''
      return (
        <>
          <rect x={0} y={0} width={node.width} height={node.height} strokeWidth={1.6} {...line} />
          {text(name, node.width / 2, 18, { fontWeight: 600 })}
        </>
      )
    }
  },

  [LIFELINE]: {
    label: 'Lifeline',
    defaultSize: { width: 150, height: 420 },
    resizable: true,
    labelPlacement: 'none',
    render: (node) => {
      const name = typeof node.attrs['name'] === 'string' ? (node.attrs['name'] as string) : ''
      return (
        <>
          <rect x={0} y={0} width={node.width} height={LIFELINE_HEAD} strokeWidth={1.6} {...line} />
          {/* The name is underlined: the lifeline stands for an instance, not for a
             class. */}
          {text(name, node.width / 2, LIFELINE_HEAD / 2 + 1, { textDecoration: 'underline' })}
          <path
            d={`M${node.width / 2} ${LIFELINE_HEAD} V${node.height}`}
            stroke="var(--shape-stroke)"
            strokeWidth={1.3}
            strokeDasharray="6 5"
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        </>
      )
    }
  },

  [EXECUTION]: {
    label: 'Activation bar',
    shortLabel: 'Activation',
    defaultSize: { width: 14, height: 110 },
    resizable: true,
    labelPlacement: 'none',
    render: (node) => <rect x={0} y={0} width={node.width} height={node.height} strokeWidth={1.4} {...line} />
  },

  [FRAGMENT]: {
    label: 'Combined fragment',
    shortLabel: 'Fragment',
    defaultSize: { width: 420, height: 220 },
    resizable: true,
    labelPlacement: 'none',
    defaultAttrs: { operator: 'alt', guard: '' },
    render: (node) => {
      const operator = typeof node.attrs['operator'] === 'string' ? (node.attrs['operator'] as string) : 'alt'
      const guard = typeof node.attrs['guard'] === 'string' ? (node.attrs['guard'] as string) : ''
      const tagB = 58
      const tagH = 20
      return (
        <>
          <rect x={0} y={0} width={node.width} height={node.height} fill="none" stroke="var(--shape-stroke)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          {/* Pentagonal tab top left with the operator. */}
          <path
            d={`M0 0 H${tagB} L${tagB - 9} ${tagH} H0 Z`}
            fill="var(--shape-fill)"
            stroke="var(--shape-stroke)"
            strokeWidth={1.3}
            vectorEffect="non-scaling-stroke"
          />
          <text className="canvas__label" x={8} y={tagH / 2 + 1} textAnchor="start" fontSize={FONT} fontWeight={600}>
            {operator}
          </text>
          {guard && (
            <text className="canvas__label" x={tagB + 10} y={tagH / 2 + 1} textAnchor="start" fontSize={FONT}>
              [{guard}]
            </text>
          )}
        </>
      )
    }
  },

  [COMPONENT]: {
    label: 'Component',
    defaultSize: { width: 190, height: 90 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <>
        <rect x={0} y={0} width={node.width} height={node.height} strokeWidth={1.6} {...line} />
        <text className="canvas__label" x={node.width / 2} y={16} textAnchor="middle" fontSize={FONT - 0.5}>
          «component»
        </text>
        {/* The traditional component symbol, top right. */}
        <g transform={`translate(${node.width - 30} 10)`}>
          <rect x={4} y={0} width={18} height={20} strokeWidth={1.2} {...line} />
          <rect x={0} y={4} width={9} height={5} strokeWidth={1.2} {...line} />
          <rect x={0} y={12} width={9} height={5} strokeWidth={1.2} {...line} />
        </g>
      </>
    )
  },

  [PORT]: {
    label: 'Port',
    defaultSize: { width: 18, height: 18 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    render: (node) => <rect x={0} y={0} width={node.width} height={node.height} strokeWidth={1.5} {...line} />
  },

  [PROVIDED]: {
    label: 'Provided interface',
    shortLabel: 'Provided',
    defaultSize: { width: 44, height: 22 },
    resizable: false,
    labelPlacement: 'below',
    // Ball on a stick.
    render: (node) => (
      <g stroke="var(--shape-stroke)" strokeWidth={1.5} vectorEffect="non-scaling-stroke">
        <path d={`M0 ${node.height / 2} H${node.width - node.height / 2}`} fill="none" />
        <circle cx={node.width - node.height / 2} cy={node.height / 2} r={node.height / 2 - 1} fill="var(--shape-fill)" />
      </g>
    )
  },

  [REQUIRED]: {
    label: 'Required interface',
    shortLabel: 'Required',
    defaultSize: { width: 44, height: 22 },
    resizable: false,
    labelPlacement: 'below',
    // Socket on a stick: the half circle opens towards the ball.
    render: (node) => {
      const r = node.height / 2 - 1
      const cx = node.width - node.height / 2
      return (
        <g stroke="var(--shape-stroke)" strokeWidth={1.5} fill="none" vectorEffect="non-scaling-stroke">
          <path d={`M0 ${node.height / 2} H${cx}`} />
          <path d={`M${cx} ${node.height / 2 - r} A${r} ${r} 0 0 1 ${cx} ${node.height / 2 + r}`} />
        </g>
      )
    }
  },

  [DEPLOYMENT_NODE]: {
    label: 'Node (deployment)',
    shortLabel: 'Node',
    defaultSize: { width: 190, height: 110 },
    resizable: true,
    labelPlacement: 'inside',
    // Cuboid: front plus two edges into the depth.
    render: (node) => {
      const t = 14
      return (
        <>
          <rect x={0} y={t} width={node.width - t} height={node.height - t} strokeWidth={1.6} {...line} />
          <path
            d={`M0 ${t} L${t} 0 H${node.width} V${node.height - t} L${node.width - t} ${node.height} M${node.width} 0 L${node.width - t} ${t}`}
            strokeWidth={1.4}
            {...borderOnly}
          />
        </>
      )
    }
  },

  [ARTIFACT]: {
    label: 'Artifact',
    defaultSize: { width: 160, height: 70 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <>
        <rect x={0} y={0} width={node.width} height={node.height} strokeWidth={1.6} {...line} />
        {/* Leaf symbol with a folded corner, top right. */}
        <path
          d={`M${node.width - 26} 8 h12 l6 6 v14 h-18 Z M${node.width - 14} 8 v6 h6`}
          strokeWidth={1.2}
          {...borderOnly}
        />
      </>
    )
  },

  [OBJECT]: {
    label: 'Object (instance)',
    shortLabel: 'Object',
    defaultSize: { width: 190, height: 76 },
    resizable: true,
    labelPlacement: 'none',
    defaultAttrs: { attributes: '' },
    render: (node) => {
      const name = typeof node.attrs['name'] === 'string' ? (node.attrs['name'] as string) : ''
      const values = lines(node, 'attributes')
      const head = 26
      return (
        <>
          <rect x={0} y={0} width={node.width} height={node.height} strokeWidth={1.6} {...line} />
          <path d={`M0 ${head} H${node.width}`} stroke="var(--shape-stroke)" strokeWidth={1.2} fill="none" vectorEffect="non-scaling-stroke" />
          {/* Instance names are underlined -- that tells the object diagram apart from
             the class diagram. */}
          {text(name, node.width / 2, head / 2 + 1, { fontWeight: 600, textDecoration: 'underline' })}
          {values.map((z, i) => (
            <text key={i} className="canvas__label" x={9} y={head + 15 + i * 15} textAnchor="start" fontSize={FONT}>
              {z}
            </text>
          ))}
        </>
      )
    }
  }
}
