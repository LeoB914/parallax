import type { ShapeDefinition } from '../types'
import { ATTRIBUTE, ENTITY, RELATIONSHIP, WEAK_ENTITY, WEAK_RELATIONSHIP } from './rules'

/**
 * The shapes of the entity-relationship model.
 *
 * Deliberately monochrome as in the textbook: the meaning lies in the shape
 * -- rectangle, diamond, ellipse -- and in its doubling, not in colour.
 */

const line = {
  fill: 'var(--shape-fill)',
  stroke: 'var(--shape-stroke)',
  vectorEffect: 'non-scaling-stroke' as const
}

const borderOnly = { ...line, fill: 'none' }

/** Estimated text width -- the same approximation as for line wrapping. */
function textWidth(text: string, size: number): number {
  return text.length * size * 0.54
}

function diamond(w: number, h: number): string {
  return `M${w / 2} 0 L${w} ${h / 2} L${w / 2} ${h} L0 ${h / 2} Z`
}

export const SHAPES: Record<string, ShapeDefinition> = {
  [ENTITY]: {
    label: 'Entity',
    defaultSize: { width: 152, height: 62 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <rect x={0} y={0} width={node.width} height={node.height} strokeWidth={1.7} {...line} />
    )
  },

  [WEAK_ENTITY]: {
    label: 'Weak entity',
    shortLabel: 'Weak',
    defaultSize: { width: 152, height: 62 },
    resizable: true,
    labelPlacement: 'inside',
    // Double border: the traditional mark of the weak entity.
    render: (node) => (
      <>
        <rect x={0} y={0} width={node.width} height={node.height} strokeWidth={1.7} {...line} />
        <rect x={5} y={5} width={node.width - 10} height={node.height - 10} strokeWidth={1.3} {...borderOnly} />
      </>
    )
  },

  [RELATIONSHIP]: {
    label: 'Relationship',
    defaultSize: { width: 134, height: 78 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => <path d={diamond(node.width, node.height)} strokeWidth={1.7} {...line} />
  },

  [WEAK_RELATIONSHIP]: {
    label: 'Identifying relationship',
    shortLabel: 'Identifying',
    defaultSize: { width: 134, height: 78 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => (
      <>
        <path d={diamond(node.width, node.height)} strokeWidth={1.7} {...line} />
        <path
          d={diamond(node.width - 14, node.height - 14)}
          transform="translate(7 7)"
          strokeWidth={1.3}
          {...borderOnly}
        />
      </>
    )
  },

  [ATTRIBUTE]: {
    label: 'Attribute',
    defaultSize: { width: 124, height: 46 },
    resizable: true,
    labelPlacement: 'inside',
    defaultAttrs: { datatype: 'VARCHAR(255)' },
    render: (node) => {
      const rx = node.width / 2
      const ry = node.height / 2
      const derived = node.attrs['derived'] === true
      const multivalued = node.attrs['multi'] === true
      const name = typeof node.attrs['name'] === 'string' ? (node.attrs['name'] as string) : ''
      const key = node.attrs['key'] === true

      return (
        <>
          <ellipse
            cx={rx}
            cy={ry}
            rx={rx - 1}
            ry={ry - 1}
            strokeWidth={1.6}
            strokeDasharray={derived ? '5 3' : undefined}
            {...line}
          />
          {/* Multivalued: double ellipse. */}
          {multivalued && (
            <ellipse
              cx={rx}
              cy={ry}
              rx={rx - 6}
              ry={ry - 5}
              strokeWidth={1.3}
              strokeDasharray={derived ? '5 3' : undefined}
              {...borderOnly}
            />
          )}
          {/* Key attributes are underlined. The canvas draws the label itself; only
             the line is added here. */}
          {key && name !== '' && (
            <path
              d={`M${rx - Math.min(textWidth(name, 12), node.width - 20) / 2} ${ry + 8} h${Math.min(textWidth(name, 12), node.width - 20)}`}
              stroke="var(--shape-stroke)"
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </>
      )
    }
  }
}
