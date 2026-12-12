import { describe, expect, it } from 'vitest'
import { execute } from '../../model/commands'
import { makeEdge, makeNode } from '../../model/edits'
import { type ModelDocument, type ModelNode, emptyDocument } from '../../model/types'
import {
  EVENT_DEFINITIONS,
  EVENT_MATRIX,
  canConnectMessageFlow,
  canConnectSequenceFlow,
  definitionsFor,
  eventPositionOf,
  inferEdgeType,
  isCatching,
  isDefinitionAllowed,
  poolOf
} from './rules'

function docWith(nodes: ModelNode[]): ModelDocument {
  let doc = emptyDocument('bpmn')
  for (const node of nodes) doc = execute(doc, { kind: 'createNode', node }).doc
  return doc
}

const at = (type: string, extra: Partial<ModelNode> = {}): ModelNode => ({
  ...makeNode({ type, x: 0, y: 0, width: 36, height: 36 }),
  ...extra
})

describe('validity matrix of events', () => {
  // The number 63 is in the element catalogue. If it tips over here, either
  // the matrix is wrong or the catalogue is out of date -- both have to show.
  it('contains exactly 63 valid event representations', () => {
    const sum = EVENT_DEFINITIONS.reduce((n, d) => n + EVENT_MATRIX[d].length, 0)
    expect(sum).toBe(63)
  })

  it('allows “none” only at start, throwing intermediate and end', () => {
    expect(EVENT_MATRIX.none).toEqual(['start', 'intermediateThrow', 'end'])
  })

  it('allows “terminate” only at the end', () => {
    expect(EVENT_MATRIX.terminate).toEqual(['end'])
  })

  it('allows “link” only at intermediate events', () => {
    expect(EVENT_MATRIX.link).toEqual(['intermediateCatch', 'intermediateThrow'])
  })

  it('allows message and signal in every position', () => {
    expect(EVENT_MATRIX.message).toHaveLength(8)
    expect(EVENT_MATRIX.signal).toHaveLength(8)
  })

  it('allows “parallel multiple” only in catching positions', () => {
    for (const position of EVENT_MATRIX.parallelMultiple) {
      expect(isCatching(position)).toBe(true)
    }
  })

  it('offers at least one definition for every position', () => {
    for (const position of ['start', 'intermediateCatch', 'intermediateThrow', 'end'] as const) {
      expect(definitionsFor(position).length).toBeGreaterThan(0)
    }
  })

  it('refuses timer events at the end', () => {
    expect(isDefinitionAllowed('timer', 'end')).toBe(false)
  })
})

describe('position of an event', () => {
  it('tells a top-level start from an event subprocess start', () => {
    const sub = at('bpmn:SubProcess', { attrs: { triggeredByEvent: true } })
    const upper = at('bpmn:StartEvent')
    const inside = at('bpmn:StartEvent', { parent: sub.id })
    const doc = docWith([sub, upper, inside])
    expect(eventPositionOf(doc, doc.nodes[upper.id]!)).toBe('start')
    expect(eventPositionOf(doc, doc.nodes[inside.id]!)).toBe('eventSubStartInterrupting')
  })

  it('detects non-interrupting boundary events', () => {
    const boundary = at('bpmn:BoundaryEvent', { attrs: { isInterrupting: false } })
    const doc = docWith([boundary])
    expect(eventPositionOf(doc, doc.nodes[boundary.id]!)).toBe('boundaryNonInterrupting')
  })

  it('returns nothing for non-events', () => {
    const task = at('bpmn:Task')
    expect(eventPositionOf(docWith([task]), task)).toBeNull()
  })
})

describe('pool membership', () => {
  it('finds the pool across several levels', () => {
    const pool = at('bpmn:Participant')
    const sub = at('bpmn:SubProcess', { parent: pool.id })
    const task = at('bpmn:Task', { parent: sub.id })
    const doc = docWith([pool, sub, task])
    expect(poolOf(doc, task.id)).toBe(pool.id)
  })

  it('returns no pool at the top level', () => {
    const task = at('bpmn:Task')
    expect(poolOf(docWith([task]), task.id)).toBeNull()
  })
})

describe('sequence flow', () => {
  it('forbids an outgoing flow at the end event', () => {
    const end = at('bpmn:EndEvent')
    const task = at('bpmn:Task')
    const doc = docWith([end, task])
    expect(canConnectSequenceFlow(doc, end, task).ok).toBe(false)
  })

  it('forbids an incoming flow at the start event', () => {
    const task = at('bpmn:Task')
    const start = at('bpmn:StartEvent')
    const doc = docWith([task, start])
    expect(canConnectSequenceFlow(doc, task, start).ok).toBe(false)
  })

  // The most important rule of the whole notation.
  it('never crosses a pool boundary', () => {
    const poolA = at('bpmn:Participant')
    const poolB = at('bpmn:Participant')
    const a = at('bpmn:Task', { parent: poolA.id })
    const b = at('bpmn:Task', { parent: poolB.id })
    const doc = docWith([poolA, poolB, a, b])
    const verdict = canConnectSequenceFlow(doc, a, b)
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toMatch(/pool boundary/)
  })

  it('allows the flow within the same pool', () => {
    const pool = at('bpmn:Participant')
    const a = at('bpmn:Task', { parent: pool.id })
    const b = at('bpmn:Task', { parent: pool.id })
    expect(canConnectSequenceFlow(docWith([pool, a, b]), a, b).ok).toBe(true)
  })

  it('keeps annotations out of the control flow', () => {
    const note = at('bpmn:TextAnnotation')
    const task = at('bpmn:Task')
    expect(canConnectSequenceFlow(docWith([note, task]), task, note).ok).toBe(false)
  })
})

describe('message flow', () => {
  it('only runs between different pools', () => {
    const poolA = at('bpmn:Participant')
    const poolB = at('bpmn:Participant')
    const a = at('bpmn:Task', { parent: poolA.id })
    const b = at('bpmn:Task', { parent: poolB.id })
    const c = at('bpmn:Task', { parent: poolA.id })
    const doc = docWith([poolA, poolB, a, b, c])
    expect(canConnectMessageFlow(doc, a, b).ok).toBe(true)
    expect(canConnectMessageFlow(doc, a, c).ok).toBe(false)
  })
})

describe('inferring the connection type', () => {
  it('picks the message flow between pools', () => {
    const poolA = at('bpmn:Participant')
    const poolB = at('bpmn:Participant')
    const a = at('bpmn:Task', { parent: poolA.id })
    const b = at('bpmn:Task', { parent: poolB.id })
    expect(inferEdgeType(docWith([poolA, poolB, a, b]), a, b)).toBe('bpmn:MessageFlow')
  })

  it('picks the association for annotations', () => {
    const note = at('bpmn:TextAnnotation')
    const task = at('bpmn:Task')
    expect(inferEdgeType(docWith([note, task]), task, note)).toBe('bpmn:Association')
  })

  it('picks the data association for data elements', () => {
    const data = at('bpmn:DataObjectReference')
    const task = at('bpmn:Task')
    expect(inferEdgeType(docWith([data, task]), task, data)).toBe('bpmn:DataAssociation')
  })

  it('picks the sequence flow by default', () => {
    const a = at('bpmn:Task')
    const b = at('bpmn:Task')
    expect(inferEdgeType(docWith([a, b]), a, b)).toBe('bpmn:SequenceFlow')
  })
})

describe('avoid unused import', () => {
  it('creates edges as expected', () => {
    const a = at('bpmn:Task')
    const b = at('bpmn:Task')
    const edge = makeEdge('bpmn:SequenceFlow', a.id, b.id)
    expect(edge.source).toBe(a.id)
  })
})
