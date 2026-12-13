import { beforeEach, describe, expect, it } from 'vitest'
import { execute } from '../../model/commands'
import { makeEdge, makeNode } from '../../model/edits'
import { resetIds } from '../../model/ids'
import { type ModelDocument, type ModelNode, emptyDocument } from '../../model/types'
import {
  AND,
  APP,
  APP_ASSIGNMENT,
  CONTROL_FLOW,
  EVENT,
  FUNCTION,
  INFO,
  INFORMATION_FLOW,
  OR,
  ORG_UNIT,
  PATH,
  XOR,
  canConnect,
  inferEdgeType,
  validate
} from './rules'

beforeEach(() => resetIds())

const node = (type: string): ModelNode => makeNode({ type, x: 0, y: 0, width: 100, height: 50 })

function build(nodes: ModelNode[], edges: [ModelNode, ModelNode, string?][] = []): ModelDocument {
  let doc = emptyDocument('epc')
  for (const node of nodes) doc = execute(doc, { kind: 'createNode', node }).doc
  for (const [a, b, type] of edges) {
    doc = execute(doc, { kind: 'createEdge', edge: makeEdge(type ?? CONTROL_FLOW, a.id, b.id) }).doc
  }
  return doc
}

describe('alternation of event and function', () => {
  it('forbids two events in a row', () => {
    const a = node(EVENT)
    const b = node(EVENT)
    const verdict = canConnect(build([a, b]), a, b, CONTROL_FLOW)
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toMatch(/function/)
  })

  it('forbids two functions in a row', () => {
    const a = node(FUNCTION)
    const b = node(FUNCTION)
    const verdict = canConnect(build([a, b]), a, b, CONTROL_FLOW)
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toMatch(/event/)
  })

  it('allows alternation in both directions', () => {
    const e = node(EVENT)
    const f = node(FUNCTION)
    const doc = build([e, f])
    expect(canConnect(doc, e, f, CONTROL_FLOW).ok).toBe(true)
    expect(canConnect(doc, f, e, CONTROL_FLOW).ok).toBe(true)
  })

  it('allows connectors in between', () => {
    const e = node(EVENT)
    const k = node(AND)
    const doc = build([e, k])
    expect(canConnect(doc, e, k, CONTROL_FLOW).ok).toBe(true)
    expect(canConnect(doc, k, e, CONTROL_FLOW).ok).toBe(true)
  })

  it('keeps information objects out of the control flow', () => {
    const i = node(INFO)
    const f = node(FUNCTION)
    expect(canConnect(build([i, f]), i, f, CONTROL_FLOW).ok).toBe(false)
  })
})

describe('an event makes no decision', () => {
  // The best-known rule of the EPC -- it shows whether a tool really masters
  // the notation.
  it('reports a splitting XOR after an event', () => {
    const e = node(EVENT)
    const x = node(XOR)
    const f1 = node(FUNCTION)
    const f2 = node(FUNCTION)
    const doc = build([e, x, f1, f2], [[e, x], [x, f1], [x, f2]])
    const findings = validate(doc)
    expect(findings.some((p) => p.severity === 'error' && /no decision/.test(p.message))).toBe(true)
  })

  it('allows a splitting AND after an event', () => {
    const e = node(EVENT)
    const u = node(AND)
    const f1 = node(FUNCTION)
    const f2 = node(FUNCTION)
    const doc = build([e, u, f1, f2], [[e, u], [u, f1], [u, f2]])
    expect(validate(doc).some((p) => /no decision/.test(p.message))).toBe(false)
  })

  it('allows a splitting XOR after a function', () => {
    const f = node(FUNCTION)
    const x = node(XOR)
    const e1 = node(EVENT)
    const e2 = node(EVENT)
    const doc = build([f, x, e1, e2], [[f, x], [x, e1], [x, e2]])
    expect(validate(doc).some((p) => /no decision/.test(p.message))).toBe(false)
  })

  it('allows a joining XOR after an event', () => {
    const e1 = node(EVENT)
    const e2 = node(EVENT)
    const x = node(XOR)
    const f = node(FUNCTION)
    const doc = build([e1, e2, x, f], [[e1, x], [e2, x], [x, f]])
    expect(validate(doc).some((p) => /no decision/.test(p.message))).toBe(false)
  })
})

describe('connectors', () => {
  it('reports a connector that splits and joins at once', () => {
    const f1 = node(FUNCTION)
    const f2 = node(FUNCTION)
    const k = node(AND)
    const e1 = node(EVENT)
    const e2 = node(EVENT)
    const doc = build([f1, f2, k, e1, e2], [[f1, k], [f2, k], [k, e1], [k, e2]])
    expect(validate(doc).some((p) => /not both/.test(p.message))).toBe(true)
  })
})

describe('start and end', () => {
  it('reports a process that starts with a function', () => {
    const f = node(FUNCTION)
    const e = node(EVENT)
    const doc = build([f, e], [[f, e]])
    expect(validate(doc).some((p) => /starts with an event/.test(p.message))).toBe(true)
  })

  it('accepts a proper chain without problems', () => {
    const start = node(EVENT)
    const f = node(FUNCTION)
    const end = node(EVENT)
    const doc = build([start, f, end], [[start, f], [f, end]])
    expect(validate(doc).filter((p) => p.severity === 'error')).toHaveLength(0)
  })
})

describe('assignments', () => {
  it('connects organisational units only to functions', () => {
    const o = node(ORG_UNIT)
    const f = node(FUNCTION)
    const e = node(EVENT)
    const doc = build([o, f, e])
    expect(inferEdgeType(doc, o, f)).toBe('epc:OrganisationAssignment')
    expect(canConnect(doc, o, e, 'epc:OrganisationAssignment').ok).toBe(false)
  })

  it('connects information objects only to functions', () => {
    const i = node(INFO)
    const f = node(FUNCTION)
    const e = node(EVENT)
    const doc = build([i, f, e])
    expect(inferEdgeType(doc, i, f)).toBe(INFORMATION_FLOW)
    expect(canConnect(doc, i, e, INFORMATION_FLOW).ok).toBe(false)
  })

  it('picks the control flow by default', () => {
    const e = node(EVENT)
    const f = node(FUNCTION)
    expect(inferEdgeType(build([e, f]), e, f)).toBe(CONTROL_FLOW)
  })
})

const errors = (doc: ModelDocument) => validate(doc).filter((p) => p.severity === 'error')
const messages = (doc: ModelDocument) => validate(doc).map((p) => p.message).join('\n')

describe('alternation across connectors', () => {
  it('rejects an event after a connector that follows an event', () => {
    const e1 = node(EVENT)
    const k = node(XOR)
    const e2 = node(EVENT)
    const doc = build([e1, k, e2], [[e1, k]])
    const verdict = canConnect(doc, k, e2, CONTROL_FLOW)
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toMatch(/across connectors/)
  })

  it('looks through chains of connectors', () => {
    const f1 = node(FUNCTION)
    const a = node(AND)
    const b = node(XOR)
    const f2 = node(FUNCTION)
    const doc = build([f1, a, b, f2], [[f1, a], [a, b]])
    expect(canConnect(doc, b, f2, CONTROL_FLOW).ok).toBe(false)
  })

  it('reports an existing event-connector-event chain', () => {
    const f = node(FUNCTION)
    const e1 = node(EVENT)
    const e2 = node(EVENT)
    const k = node(XOR)
    const e3 = node(EVENT)
    const doc = build([f, e1, e2, k, e3], [[e1, k], [e2, k], [k, e3]])
    expect(messages(doc)).toMatch(/not followed by another event, also across connectors/)
  })

  it('reports a splitting XOR reached from an event through a join', () => {
    const e1 = node(EVENT)
    const e2 = node(EVENT)
    const join = node(AND)
    const split = node(XOR)
    const f1 = node(FUNCTION)
    const f2 = node(FUNCTION)
    const doc = build([e1, e2, join, split, f1, f2], [[e1, join], [e2, join], [join, split], [split, f1], [split, f2]])
    expect(messages(doc)).toMatch(/splitting XOR connector/)
  })
})

describe('cardinalities', () => {
  it('forbids an event that branches by itself', () => {
    const e = node(EVENT)
    const f1 = node(FUNCTION)
    const f2 = node(FUNCTION)
    const doc = build([e, f1, f2], [[e, f1], [e, f2]])
    expect(messages(doc)).toMatch(/event has at most one outgoing/)
  })

  it('forbids a function that joins by itself', () => {
    const e1 = node(EVENT)
    const e2 = node(EVENT)
    const f = node(FUNCTION)
    const doc = build([e1, e2, f], [[e1, f], [e2, f]])
    expect(messages(doc)).toMatch(/function has exactly one incoming/)
  })

  it('treats a connector that neither splits nor joins as an error', () => {
    const e = node(EVENT)
    const k = node(AND)
    const f = node(FUNCTION)
    const doc = build([e, k, f], [[e, k], [k, f]])
    expect(errors(doc).some((p) => p.elementId === k.id && /neither splits nor joins/.test(p.message))).toBe(true)
  })

  it('forbids a loop made of connectors only', () => {
    const e = node(EVENT)
    const a = node(XOR)
    const b = node(XOR)
    const f = node(FUNCTION)
    const doc = build([e, a, b, f], [[e, a], [a, b], [b, a], [b, f]])
    expect(messages(doc)).toMatch(/loop of connectors only/)
  })

  it('forbids duplicate and reverse control flows', () => {
    const e = node(EVENT)
    const f = node(FUNCTION)
    const doc = build([e, f], [[e, f], [e, f], [f, e]])
    expect(messages(doc)).toMatch(/already connected/)
    expect(messages(doc)).toMatch(/both directions/)
  })

  it('reports a chain without a start event', () => {
    const e1 = node(EVENT)
    const f1 = node(FUNCTION)
    const e2 = node(EVENT)
    const f2 = node(FUNCTION)
    const doc = build([e1, f1, e2, f2], [[e1, f1], [f1, e2], [e2, f2], [f2, e1]])
    expect(messages(doc)).toMatch(/no start event/)
    expect(messages(doc)).toMatch(/no end event/)
  })

  it('warns about parts not connected to the chain', () => {
    const start = node(EVENT)
    const f = node(FUNCTION)
    const end = node(EVENT)
    const stray = node(EVENT)
    const doc = build([start, f, end, stray], [[start, f], [f, end]])
    const found = validate(doc).filter((p) => /Not connected/.test(p.message))
    expect(found.map((p) => p.elementId)).toEqual([stray.id])
  })
})

describe('process interfaces', () => {
  const linked = (n: ModelNode): ModelNode => ({ ...n, attrs: { linkedProcess: 'Shipping' } })

  it('accepts process interfaces at the start and at the end', () => {
    const from = linked(node(PATH))
    const e1 = node(EVENT)
    const f = node(FUNCTION)
    const e2 = node(EVENT)
    const to = linked(node(PATH))
    const doc = build([from, e1, f, e2, to], [[from, e1], [e1, f], [f, e2], [e2, to]])
    expect(validate(doc)).toEqual([])
  })

  it('links a process interface through an event only', () => {
    const p = node(PATH)
    const f = node(FUNCTION)
    const verdict = canConnect(build([p, f]), f, p, CONTROL_FLOW)
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toMatch(/process interface/)
  })

  it('reports a process interface in the middle of the chain', () => {
    const e1 = node(EVENT)
    const p = linked(node(PATH))
    const e2 = node(EVENT)
    const doc = build([e1, p, e2], [[e1, p], [p, e2]])
    expect(messages(doc)).toMatch(/start or end of the chain/)
  })

  it('warns when a process interface names no process', () => {
    const e = node(EVENT)
    const p = node(PATH)
    const doc = build([e, p], [[e, p]])
    expect(validate(doc).some((x) => x.severity === 'warning' && /does not name/.test(x.message))).toBe(true)
  })
})

describe('application systems', () => {
  it('are assigned to functions', () => {
    const a = node(APP)
    const f = node(FUNCTION)
    const e = node(EVENT)
    const doc = build([a, f, e])
    expect(inferEdgeType(doc, a, f)).toBe(APP_ASSIGNMENT)
    expect(canConnect(doc, a, e, APP_ASSIGNMENT).ok).toBe(false)
  })

  it('warn when assigned to nothing', () => {
    const a = node(APP)
    expect(validate(build([a])).some((p) => /Not assigned/.test(p.message))).toBe(true)
  })
})

describe('OR connectors', () => {
  it('may split after a function', () => {
    const e1 = node(EVENT)
    const f = node(FUNCTION)
    const k = node(OR)
    const e2 = node(EVENT)
    const e3 = node(EVENT)
    const doc = build([e1, f, k, e2, e3], [[e1, f], [f, k], [k, e2], [k, e3]])
    expect(errors(doc)).toEqual([])
  })
})
