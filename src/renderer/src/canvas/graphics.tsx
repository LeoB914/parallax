import { memo } from 'react'
import { LINE_FACTOR, fitText, wrapText } from '../language/text'
import type { LanguagePack } from '../language/types'
import type { Attrs, ModelDocument, ModelNode } from '../model/types'

/**
 * The pure rendering of nodes and edges.
 *
 * Deliberately separated from the canvas: screen and export use the same
 * components. If there were two paths they would drift apart over time --
 * which is exactly why in many tools the output looks different from what
 * was drawn.
 */

export const LABEL_SIZE = 12

/**
 * How much an edge is shortened at its target. The markers sit with their
 * tip (refX) on the line end; it is shortened only by half the stroke width
 * so the round line cap does not stick out over the border -- more would
 * leave a gap.
 */
export const EDGE_END_INSET = 0.8

/** Arrowheads and markers of the connection types. */
export function EdgeMarkers() {
  return (
    <>
      <marker id="mk-sequence" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 1L9 5L0 9z" fill="var(--edge-stroke)" />
      </marker>
      <marker id="mk-association" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
        <path d="M0 1L9 5L0 9" fill="none" stroke="var(--edge-stroke)" strokeWidth="1.4" />
      </marker>
      {/* Message flow: open arrowhead at the target, small circle at the source */}
      <marker id="mk-message" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
        <path d="M0 1L9 5L0 9z" fill="var(--surface-canvas)" stroke="var(--edge-stroke)" strokeWidth="1.2" />
      </marker>
      <marker id="mk-message-start" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto">
        <circle cx="5" cy="5" r="3.6" fill="var(--surface-canvas)" stroke="var(--edge-stroke)" strokeWidth="1.2" />
      </marker>
      {/* UML: inheritance triangle, diamonds for aggregation and composition,
         open arrowhead for dependencies. */}
      <marker id="mk-triangle" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="12" markerHeight="12" orient="auto-start-reverse">
        <path d="M1 1 L11 6 L1 11 Z" fill="var(--surface-canvas)" stroke="var(--edge-stroke)" strokeWidth="1.3" />
      </marker>
      <marker id="mk-diamond-hollow" viewBox="0 0 18 12" refX="17" refY="6" markerWidth="16" markerHeight="12" orient="auto-start-reverse">
        <path d="M1 6 L9 2 L17 6 L9 10 Z" fill="var(--surface-canvas)" stroke="var(--edge-stroke)" strokeWidth="1.3" />
      </marker>
      <marker id="mk-diamond-filled" viewBox="0 0 18 12" refX="17" refY="6" markerWidth="16" markerHeight="12" orient="auto-start-reverse">
        <path d="M1 6 L9 2 L17 6 L9 10 Z" fill="var(--edge-stroke)" stroke="var(--edge-stroke)" strokeWidth="1.3" />
      </marker>
      <marker id="mk-open-arrow" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
        <path d="M2 1 L11 6 L2 11" fill="none" stroke="var(--edge-stroke)" strokeWidth="1.4" />
      </marker>
      {/* Crow's foot notation in the ERM. The symbols point to the entity and are
         therefore needed at both ends -- `auto-start-reverse` flips them at the
         start of the edge automatically. */}
      <marker id="mk-cf-one" viewBox="0 0 16 18" refX="14" refY="9" markerWidth="14" markerHeight="16" orient="auto-start-reverse">
        <path d="M10 1 V17" fill="none" stroke="var(--edge-stroke)" strokeWidth="1.5" />
      </marker>
      <marker id="mk-cf-many" viewBox="0 0 16 18" refX="15" refY="9" markerWidth="14" markerHeight="16" orient="auto-start-reverse">
        <path d="M15 9 L1 1 M15 9 L1 9 M15 9 L1 17" fill="none" stroke="var(--edge-stroke)" strokeWidth="1.5" />
      </marker>
      <marker id="mk-cf-one-opt" viewBox="0 0 24 18" refX="22" refY="9" markerWidth="20" markerHeight="16" orient="auto-start-reverse">
        <circle cx="4" cy="9" r="3.2" fill="var(--surface-canvas)" stroke="var(--edge-stroke)" strokeWidth="1.4" />
        <path d="M15 1 V17" fill="none" stroke="var(--edge-stroke)" strokeWidth="1.5" />
      </marker>
      <marker id="mk-cf-many-opt" viewBox="0 0 24 18" refX="23" refY="9" markerWidth="20" markerHeight="16" orient="auto-start-reverse">
        <circle cx="4" cy="9" r="3.2" fill="var(--surface-canvas)" stroke="var(--edge-stroke)" strokeWidth="1.4" />
        <path d="M23 9 L9 1 M23 9 L9 9 M23 9 L9 17" fill="none" stroke="var(--edge-stroke)" strokeWidth="1.5" />
      </marker>
      {/* Inhibitor arc in the Petri net: open circle instead of an arrowhead. */}
      <marker id="mk-inhibitor" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto">
        <circle cx="5" cy="5" r="3.8" fill="var(--surface-canvas)" stroke="var(--edge-stroke)" strokeWidth="1.4" />
      </marker>
    </>
  )
}

/**
 * A model element. Deliberately receives single values instead of a
 * rectangle object: an object created anew on every render would never be
 * equal and would make skipping unchanged elements impossible.
 */
/** Space a label inside a node keeps from the border, per side. */
export const LABEL_INSET = { x: 6, y: 4 }
/** Width of a label below a node. */
export const BELOW_LABEL_WIDTH = 110

/**
 * Lines and font size of a node label. Inside the shape the label follows the
 * size of the element; below it, it has a fixed width.
 */
export function labelLayout(
  placement: 'inside' | 'below' | 'none',
  name: string,
  width: number,
  height: number
): { lines: string[]; fontSize: number } {
  // 'none' means: the shape draws its label itself (pools, lanes).
  if (placement === 'none') return { lines: [], fontSize: LABEL_SIZE }
  if (placement === 'below') return { lines: wrapText(name, BELOW_LABEL_WIDTH, LABEL_SIZE, 2), fontSize: LABEL_SIZE }
  return fitText(name, width - 2 * LABEL_INSET.x, height - 2 * LABEL_INSET.y, LABEL_SIZE)
}

export const NodeGraphics = memo(function NodeGraphics({
  node,
  doc,
  overlay,
  x,
  y,
  width,
  height,
  pack,
  selected,
  px,
  hideLabel = false
}: {
  node: ModelNode
  doc: ModelDocument
  /** Attributes that only affect the drawing -- e.g. the current marking. */
  overlay?: Attrs | undefined
  x: number
  y: number
  width: number
  height: number
  pack: LanguagePack
  selected: boolean
  px: number
  /** The label is being edited in place right now -- the editor shows it instead. */
  hideLabel?: boolean
}) {
  const shape = pack.shapes[node.type]
  const name = typeof node.attrs['name'] === 'string' ? (node.attrs['name'] as string) : ''

  if (!shape) {
    // Unknown type: make it visible instead of silently swallowing it.
    return (
      <g transform={`translate(${x} ${y})`}>
        <rect width={width} height={height} fill="none" stroke="var(--danger)" strokeDasharray="4 3" />
      </g>
    )
  }

  const inside = shape.labelPlacement === 'inside'
  const { lines, fontSize } = labelLayout(shape.labelPlacement, name, width, height)
  const lineHeight = fontSize * LINE_FACTOR
  const firstY = inside
    ? height / 2 - ((lines.length - 1) * lineHeight) / 2
    : height + LABEL_SIZE + 4

  return (
    <g transform={`translate(${x} ${y})`}>
      {/* The shape draws in its own coordinate system. */}
      {shape.render({ ...node, x: 0, y: 0, width, height, attrs: overlay ? { ...node.attrs, ...overlay } : node.attrs }, doc)}

      {lines.length > 0 && !hideLabel && (
        <text className="canvas__label" x={width / 2} y={firstY} textAnchor="middle" fontSize={fontSize}>
          {lines.map((line, i) => (
            <tspan key={i} x={width / 2} dy={i === 0 ? 0 : lineHeight}>
              {line}
            </tspan>
          ))}
        </text>
      )}

      {selected && (
        <rect
          className="canvas__selected"
          x={-4 * px}
          y={-4 * px}
          width={width + 8 * px}
          height={height + 8 * px}
          rx={6 * px}
          strokeWidth={1.5 * px}
        />
      )}
    </g>
  )
})

export const EdgeGraphics = memo(function EdgeGraphics({
  d,
  dashed,
  dotted,
  marker,
  startMarker,
  condition,
  x1,
  y1,
  x2,
  y2,
  label,
  labelX,
  labelY,
  startLabel,
  endLabel,
  endX,
  endY,
  endDirX,
  endDirY,
  selected,
  px
}: {
  d: string
  dashed: boolean
  dotted: boolean
  marker: string
  startMarker?: string | undefined
  /** Label in the middle of the edge, e.g. an edge weight. */
  label?: string | undefined
  labelX?: number | undefined
  labelY?: number | undefined
  /** Labels right at the ends -- the multiplicities in UML. */
  startLabel?: string | undefined
  endLabel?: string | undefined
  /** Last point and direction of the edge -- for the label at the target. */
  endX?: number | undefined
  endY?: number | undefined
  endDirX?: number | undefined
  endDirY?: number | undefined
  /** 'conditional' puts a diamond, 'default' a slash at the source. */
  condition: string
  x1: number
  y1: number
  x2: number
  y2: number
  selected: boolean
  px: number
}) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1
  const ux = (x2 - x1) / len
  const uy = (y2 - y1) / len
  const angle = (Math.atan2(uy, ux) * 180) / Math.PI

  const exLen = Math.hypot(endDirX ?? 0, endDirY ?? 0) || 1
  const exx = (endDirX ?? 0) / exLen
  const exy = (endDirY ?? 0) / exLen

  const dashPattern = dotted ? `${1.6 * px} ${3.4 * px}` : dashed ? `${7 * px} ${5 * px}` : undefined

  return (
    <g>
      {selected && <path className="canvas__edge-selected" d={d} strokeWidth={7 * px} />}
      <path
        className="canvas__edge"
        d={d}
        strokeDasharray={dashPattern}
        markerEnd={marker === 'none' ? undefined : `url(#mk-${marker})`}
        markerStart={startMarker ? `url(#mk-${startMarker})` : undefined}
      />

      {/* Conditional flow: small diamond at the source. */}
      {condition === 'conditional' && (
        <g transform={`translate(${x1 + ux * 9 * px} ${y1 + uy * 9 * px}) rotate(${angle}) scale(${px})`}>
          <path d="M-9 0 L0 -5 L9 0 L0 5 Z" fill="var(--shape-fill)" stroke="var(--edge-stroke)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
        </g>
      )}

      {/* Default flow: slash at the source. */}
      {condition === 'default' && (
        <g transform={`translate(${x1 + ux * 12 * px} ${y1 + uy * 12 * px}) rotate(${angle}) scale(${px})`}>
          <path d="M-5 5 L5 -5" stroke="var(--edge-stroke)" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        </g>
      )}

      {/* Multiplicities sit close to their end, slightly beside the line -- the
         way one would write them next to it by hand. */}
      {startLabel && (
        <text className="canvas__label" x={x1 + ux * 16 - uy * 10} y={y1 + uy * 16 + ux * 10} textAnchor="middle" fontSize={11}>
          {startLabel}
        </text>
      )}
      {endLabel && endX !== undefined && endY !== undefined && (
        <text
          className="canvas__label"
          x={endX - exx * 18 - exy * 10}
          y={endY - exy * 18 + exx * 10}
          textAnchor="middle"
          fontSize={11}
        >
          {endLabel}
        </text>
      )}

      {/* Label on the edge. An opaque box behind it so the line does not run
         through the text. */}
      {label && labelX !== undefined && labelY !== undefined && (
        <g transform={`translate(${labelX} ${labelY})`}>
          {/* Like the node label, in world scale -- it should grow when zooming
             instead of staying put like a sticker. */}
          <rect
            x={-(label.length * 3.4 + 5)}
            y={-8}
            width={label.length * 6.8 + 10}
            height={16}
            rx={3}
            fill="var(--surface-canvas)"
          />
          <text className="canvas__label" x={0} y={0} textAnchor="middle" fontSize={11}>
            {label}
          </text>
        </g>
      )}
    </g>
  )
})
