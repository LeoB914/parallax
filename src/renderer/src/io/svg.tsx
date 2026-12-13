import { renderToStaticMarkup } from 'react-dom/server'
import { EDGE_END_INSET, EdgeGraphics, EdgeMarkers, LABEL_SIZE, NodeGraphics } from '../canvas/graphics'
import type { LanguagePack } from '../language/types'
import { boundsOf, labelPoint, routeOrthogonal, shortenEnd, toPath } from '../model/geometry'
import type { ModelDocument, Point, Rect } from '../model/types'

/**
 * SVG export.
 *
 * Uses the same drawing components as the screen -- what you see literally
 * is the export file. That is why the canvas was built in SVG from the start
 * and not on a pixel canvas.
 *
 * Two things have to be added for a standalone file: the app's colour
 * variables do not exist outside it, and the styles from the stylesheets
 * are missing. Both are inserted.
 */

const PADDING = 32
/** Labels below events extend beyond their rectangle. */
const LABEL_OVERHANG = 44

export type ExportTheme = 'light' | 'dark'

/** Colour values as tokens.css defines them for each mode. */
const PALETTES: Record<ExportTheme, Record<string, string>> = {
  light: {
    '--shape-fill': '#ffffff',
    '--shape-stroke': 'rgba(0,0,0,0.84)',
    '--shape-text': 'rgba(0,0,0,0.9)',
    '--shape-marker': 'rgba(0,0,0,0.7)',
    '--edge-stroke': 'rgba(0,0,0,0.72)',
    '--surface-canvas': '#ffffff',
    '--selection': '#007aff',
    '--selection-soft': 'rgba(0,122,255,0.14)',
    '--danger': '#ff3b30',
    // EPC language colours -- without them an exported process chain would come
    // out without fill.
    '--epc-event': '#ffdfe6',
    '--epc-function': '#ddf0de',
    '--epc-org': '#fff0cd',
    '--epc-info': '#e0eafb',
    '--epc-app': '#ebe6f5'
  },
  dark: {
    '--shape-fill': '#2c2c2e',
    '--shape-stroke': 'rgba(255,255,255,0.82)',
    '--shape-text': 'rgba(255,255,255,0.9)',
    '--shape-marker': 'rgba(255,255,255,0.68)',
    '--edge-stroke': 'rgba(255,255,255,0.7)',
    '--surface-canvas': '#1c1c1e',
    '--selection': '#0a84ff',
    '--selection-soft': 'rgba(10,132,255,0.22)',
    '--danger': '#ff453a',
    '--epc-event': '#4a2c34',
    '--epc-function': '#22402a',
    '--epc-org': '#453a1f',
    '--epc-info': '#22344b',
    '--epc-app': '#352f45'
  }
}

/** Replaces `var(--name)` with the actual colour value. */
function resolveVariables(svg: string, theme: ExportTheme): string {
  const palette = PALETTES[theme]
  return svg.replace(/var\((--[a-z-]+)\)/g, (match, name: string) => palette[name] ?? match)
}

function rectOf(doc: ModelDocument, id: string): Rect {
  const n = doc.nodes[id]!
  return { x: n.x, y: n.y, width: n.width, height: n.height }
}

function routeOf(doc: ModelDocument, pack: LanguagePack, id: string): readonly Point[] {
  const edge = doc.edges[id]!
  if (edge.waypoints.length > 0) return edge.waypoints
  const source = rectOf(doc, edge.source)
  const target = rectOf(doc, edge.target)
  return pack.routeEdge?.(doc, edge, source, target) ?? routeOrthogonal(source, target, pack.flowDirection)
}

export interface SvgExport {
  svg: string
  width: number
  height: number
}

export function documentToSvg(
  doc: ModelDocument,
  pack: LanguagePack,
  theme: ExportTheme = 'light'
): SvgExport {
  const rects: Rect[] = doc.nodeOrder.map((id) => {
    const r = rectOf(doc, id)
    const shape = pack.shapes[doc.nodes[id]!.type]
    // Below events and gateways the label sits outside.
    return shape?.labelPlacement === 'below'
      ? { ...r, height: r.height + LABEL_OVERHANG }
      : r
  })
  for (const id of doc.edgeOrder) {
    for (const p of routeOf(doc, pack, id)) rects.push({ x: p.x, y: p.y, width: 0, height: 0 })
  }

  const bounds = boundsOf(rects) ?? { x: 0, y: 0, width: 200, height: 120 }
  const x = bounds.x - PADDING
  const y = bounds.y - PADDING
  const width = Math.max(1, bounds.width + PADDING * 2)
  const height = Math.max(1, bounds.height + PADDING * 2)

  const backdrops = doc.nodeOrder.filter((id) => pack.isBackdrop(doc.nodes[id]!.type))
  const foreground = doc.nodeOrder.filter((id) => !pack.isBackdrop(doc.nodes[id]!.type))

  const node = (id: string) => {
    const node = doc.nodes[id]!
    return (
      <NodeGraphics
        key={id}
        node={node}
        doc={doc}
        x={node.x}
        y={node.y}
        width={node.width}
        height={node.height}
        pack={pack}
        selected={false}
        px={1}
      />
    )
  }

  const markup = renderToStaticMarkup(
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox={`${x} ${y} ${width} ${height}`}
    >
      {/* The app's styles do not exist in a standalone file -- so the few rules
         needed are written here. */}
      <style>{`
        .canvas__label { fill: var(--shape-text); font-family: -apple-system, "Segoe UI", system-ui, sans-serif; font-size: ${LABEL_SIZE}px; dominant-baseline: middle; }
        .canvas__edge { fill: none; stroke: var(--edge-stroke); stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
      `}</style>
      <defs>
        <EdgeMarkers />
      </defs>
      <rect x={x} y={y} width={width} height={height} fill="var(--surface-canvas)" />

      {backdrops.map(node)}

      {doc.edgeOrder.map((id) => {
        const edge = doc.edges[id]!
        const route = routeOf(doc, pack, id)
        if (route.length < 2) return null
        const def = pack.edges[edge.type]
        const a = route[0]!
        const b = route[1]!
        const labelText =
          pack.edgeLabel?.(edge, doc) ??
          (typeof edge.attrs['name'] === 'string' ? (edge.attrs['name'] as string) : '')
        const tokens = pack.edgeMarkers?.(edge, doc) ?? {}
        const ends = pack.edgeEndLabels?.(edge, doc) ?? {}
        const last = route.at(-1)!
        const secondLast = route.at(-2) ?? route[0]!
        const mid = labelPoint(route, pack.edgeLabelAnchor?.(edge, doc) ?? 'middle')
        return (
          <EdgeGraphics
            key={id}
            label={labelText || undefined}
            labelX={mid.x}
            labelY={mid.y}
            startLabel={ends.start}
            endLabel={ends.end}
            endX={last.x}
            endY={last.y}
            endDirX={last.x - secondLast.x}
            endDirY={last.y - secondLast.y}
            d={toPath(shortenEnd(route, EDGE_END_INSET))}
            dashed={def?.dashed ?? false}
            dotted={def?.dotted ?? false}
            marker={tokens.end ?? def?.marker ?? 'sequence'}
            startMarker={tokens.start ?? def?.startMarker}
            condition={typeof edge.attrs['conditionType'] === 'string' ? (edge.attrs['conditionType'] as string) : 'none'}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            selected={false}
            px={1}
          />
        )
      })}

      {foreground.map(node)}
    </svg>
  )

  return {
    svg: `<?xml version="1.0" encoding="UTF-8"?>\n${resolveVariables(markup, theme)}\n`,
    width,
    height
  }
}
