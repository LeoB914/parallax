import type { ReactNode } from 'react'
import type { ModelNode } from '../../model/types'
import type { ShapeDefinition } from '../types'
import { PLACE, TRANSITION, capacityOf, tokensOf } from './rules'

/**
 * The shapes of the Petri net: place, transition -- nothing more is needed.
 *
 * The place shows its tokens. During simulation the canvas inserts the
 * current marking there without changing the model; the same shape thus
 * serves both design and simulation.
 */

const line = {
  stroke: 'var(--shape-stroke)',
  vectorEffect: 'non-scaling-stroke' as const
}

/**
 * Arrangement of the tokens in a circle, as usual in the literature.
 * From six tokens on they are counted instead of dotted -- nobody can take
 * in more dots at a glance.
 */
const PATTERN: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-0.34, 0], [0.34, 0]],
  3: [[0, -0.36], [-0.32, 0.26], [0.32, 0.26]],
  4: [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]],
  5: [[-0.32, -0.32], [0.32, -0.32], [0, 0], [-0.32, 0.32], [0.32, 0.32]]
}

function tokens(count: number, r: number): ReactNode {
  if (count <= 0) return null
  const pattern = PATTERN[count]
  if (!pattern) {
    return (
      <text
        x={0}
        y={0}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={r * 0.85}
        fontWeight={600}
        fill="var(--shape-stroke)"
        fontFamily="var(--font-ui)"
      >
        {count}
      </text>
    )
  }
  return pattern.map(([x, y], i) => (
    <circle key={i} cx={x * r * 2} cy={y * r * 2} r={r * 0.16} fill="var(--shape-stroke)" />
  ))
}

export const SHAPES: Record<string, ShapeDefinition> = {
  [PLACE]: {
    label: 'Place',
    defaultSize: { width: 48, height: 48 },
    keepsAspect: true,
    resizable: false,
    labelPlacement: 'below',
    defaultAttrs: { tokens: 0 },
    render: (node: ModelNode) => {
      const r = Math.min(node.width, node.height) / 2
      const capacity = capacityOf(node)
      return (
        <g transform={`translate(${node.width / 2} ${node.height / 2})`}>
          <circle cx={0} cy={0} r={r - 1} fill="var(--shape-fill)" strokeWidth={1.6} {...line} />
          {tokens(tokensOf(node), r)}
          {/* Bounded places show their capacity outside -- otherwise the bound would be
             invisible in the picture. */}
          {capacity !== Infinity && (
            <text
              x={r - 2}
              y={-r + 2}
              textAnchor="start"
              fontSize={11}
              fill="var(--text-secondary)"
              fontFamily="var(--font-ui)"
            >
              ≤{capacity}
            </text>
          )}
        </g>
      )
    }
  },

  [TRANSITION]: {
    label: 'Transition',
    defaultSize: { width: 48, height: 48 },
    resizable: true,
    labelPlacement: 'below',
    render: (node: ModelNode) => (
      <>
        <rect
          x={0}
          y={0}
          width={node.width}
          height={node.height}
          fill="var(--shape-fill)"
          strokeWidth={1.8}
          {...line}
        />
        {/* During simulation the canvas highlights enabled transitions; in design
           the attribute is never set. */}
        {node.attrs['enabled'] === true && (
          <rect
            x={-4}
            y={-4}
            width={node.width + 8}
            height={node.height + 8}
            rx={4}
            fill="none"
            stroke="var(--sim-enabled)"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {node.attrs['enabled'] === true && (
          <rect
            x={0}
            y={0}
            width={node.width}
            height={node.height}
            fill="var(--sim-enabled)"
            opacity={0.16}
          />
        )}
      </>
    )
  }
}
