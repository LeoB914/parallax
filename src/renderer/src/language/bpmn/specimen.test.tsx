import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { execute } from '../../model/commands'
import { makeNode } from '../../model/edits'
import { type ModelDocument, type ModelNode, emptyDocument } from '../../model/types'
import { SHAPES } from './shapes'
import {
  EVENT_DEFINITIONS,
  EVENT_DEFINITION_LABELS,
  type EventDefinition,
  EVENT_MATRIX,
  type EventPosition
} from './rules'

/**
 * Specimen sheet of all valid event representations.
 *
 * Two purposes in one: the test makes sure each of the 63 combinations
 * actually draws something and that the representations differ from each
 * other -- a silently missing symbol would otherwise go unnoticed. As a
 * side effect docs/bpmn-events.svg is produced as a reference document.
 */

const CELL = 96
const HEAD = 150
const LINE_HEIGHT = 108

interface Place {
  position: EventPosition
  column: string
  /** This is how an event of this position is built in the model. */
  newBuilder: (definition: EventDefinition) => { doc: ModelDocument; node: ModelNode }
}

/** Build a single event in the right context. */
function single(type: string, attrs: Record<string, unknown>) {
  return (definition: EventDefinition) => {
    let doc = emptyDocument('bpmn')
    const node = makeNode({ type, x: 0, y: 0, width: 36, height: 36, attrs: { ...attrs, eventDefinition: definition } })
    doc = execute(doc, { kind: 'createNode', node }).doc
    return { doc, node: doc.nodes[node.id]! }
  }
}

/** Start event in an event subprocess -- needs the parent to take effect. */
function inEventSubprocess(interrupting: boolean) {
  return (definition: EventDefinition) => {
    let doc = emptyDocument('bpmn')
    const sub = makeNode({
      type: 'bpmn:SubProcess', x: -60, y: -60, width: 160, height: 160,
      attrs: { triggeredByEvent: true, isExpanded: true }
    })
    doc = execute(doc, { kind: 'createNode', node: sub }).doc
    const node = makeNode({
      type: 'bpmn:StartEvent', x: 0, y: 0, width: 36, height: 36,
      parent: sub.id,
      attrs: { eventDefinition: definition, isInterrupting: interrupting }
    })
    doc = execute(doc, { kind: 'createNode', node }).doc
    return { doc, node: doc.nodes[node.id]! }
  }
}

const PLACES: Place[] = [
  { position: 'start', column: 'Start', newBuilder: single('bpmn:StartEvent', {}) },
  { position: 'eventSubStartInterrupting', column: 'ESP interr.', newBuilder: inEventSubprocess(true) },
  { position: 'eventSubStartNonInterrupting', column: 'ESP non-interr.', newBuilder: inEventSubprocess(false) },
  { position: 'intermediateCatch', column: 'Catching', newBuilder: single('bpmn:IntermediateCatchEvent', {}) },
  { position: 'boundaryInterrupting', column: 'Boundary interr.', newBuilder: single('bpmn:BoundaryEvent', { isInterrupting: true }) },
  { position: 'boundaryNonInterrupting', column: 'Boundary non-interr.', newBuilder: single('bpmn:BoundaryEvent', { isInterrupting: false }) },
  { position: 'intermediateThrow', column: 'Throwing', newBuilder: single('bpmn:IntermediateThrowEvent', {}) },
  { position: 'end', column: 'End', newBuilder: single('bpmn:EndEvent', {}) }
]

function draw(definition: EventDefinition, place: Place): string {
  const { doc, node } = place.newBuilder(definition)
  const shape = SHAPES[node.type]!
  return renderToStaticMarkup(
    <>{shape.render({ ...node, x: 0, y: 0, width: 36, height: 36 }, doc)}</>
  )
}

describe('event specimen sheet', () => {
  it('draws each of the 63 valid combinations', () => {
    let drawn = 0
    for (const definition of EVENT_DEFINITIONS) {
      for (const place of PLACES) {
        if (!EVENT_MATRIX[definition].includes(place.position)) continue
        const markup = draw(definition, place)
        expect(markup, `${definition} @ ${place.position}`).not.toBe('')
        // Every combination has to draw at least the rings.
        expect(markup, `${definition} @ ${place.position}`).toContain('<circle')
        drawn += 1
      }
    }
    expect(drawn).toBe(63)
  })

  it('makes the event types visibly distinct', () => {
    // At the same position different definitions must look different.
    const start = PLACES[0]!
    const seen = new Map<string, EventDefinition>()
    for (const definition of EVENT_MATRIX.none.includes('start') ? EVENT_DEFINITIONS : []) {
      if (!EVENT_MATRIX[definition].includes('start')) continue
      const markup = draw(definition, start)
      const double = seen.get(markup)
      expect(double, `${definition} looks like ${double}`).toBeUndefined()
      seen.set(markup, definition)
    }
    expect(seen.size).toBeGreaterThanOrEqual(7)
  })

  it('distinguishes catching from throwing events', () => {
    // Throwing symbols are filled, catching ones open.
    const catching = draw('message', PLACES.find((s) => s.position === 'intermediateCatch')!)
    const throwing = draw('message', PLACES.find((s) => s.position === 'intermediateThrow')!)
    expect(catching).not.toBe(throwing)
  })

  it('draws non-interrupting events dashed', () => {
    const interrupting = draw('timer', PLACES.find((s) => s.position === 'boundaryInterrupting')!)
    const nonInterrupting = draw('timer', PLACES.find((s) => s.position === 'boundaryNonInterrupting')!)
    expect(interrupting).not.toContain('stroke-dasharray')
    expect(nonInterrupting).toContain('stroke-dasharray')
  })

  it('writes the specimen sheet to docs/', () => {
    const width = HEAD + PLACES.length * CELL + 24
    const height = 56 + EVENT_DEFINITIONS.length * LINE_HEIGHT + 24

    const headerRow = PLACES.map((s, i) => {
      const x = HEAD + i * CELL + CELL / 2
      return `<text x="${x}" y="40" text-anchor="middle" class="kopf">${s.column
        .split(' ')
        .map((w, j) => `<tspan x="${x}" dy="${j === 0 ? 0 : 12}">${w}</tspan>`)
        .join('')}</text>`
    }).join('')

    const lines = EVENT_DEFINITIONS.map((definition, r) => {
      const y = 56 + r * LINE_HEIGHT
      const labelText = `<text x="${HEAD - 16}" y="${y + LINE_HEIGHT / 2}" text-anchor="end" class="row">${EVENT_DEFINITION_LABELS[definition]}</text>`
      const cells = PLACES.map((place, c) => {
        if (!EVENT_MATRIX[definition].includes(place.position)) return ''
        const x = HEAD + c * CELL + (CELL - 36) / 2
        return `<g transform="translate(${x} ${y + (LINE_HEIGHT - 36) / 2})">${draw(definition, place)}</g>`
      }).join('')
      return `<g>${labelText}${cells}</g>`
    }).join('')

    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <style>
    text { font-family: -apple-system, "Segoe UI", system-ui, sans-serif; fill: rgba(0,0,0,0.6); }
    .kopf { font-size: 11px; font-weight: 600; }
    .row { font-size: 12px; dominant-baseline: middle; }
  </style>
  <rect width="${width}" height="${height}" fill="#ffffff"/>
  ${headerRow}
  ${lines}
</svg>
`.replace(/var\(--shape-fill\)/g, '#ffffff')
      .replace(/var\(--shape-stroke\)/g, 'rgba(0,0,0,0.84)')
      .replace(/var\(--shape-marker\)/g, 'rgba(0,0,0,0.7)')

    const target = resolve(__dirname, '../../../../../docs/bpmn-events.svg')
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, svg)
    expect(svg).not.toMatch(/var\(--/)
  })
})
