import { beforeEach, describe, expect, it } from 'vitest'
import { execute } from '../../model/commands'
import { makeEdge, makeNode } from '../../model/edits'
import { resetIds } from '../../model/ids'
import { type ModelDocument, type ModelNode, emptyDocument } from '../../model/types'
import {
  AND,
  CONTROL_FLOW,
  EVENT,
  FUNCTION,
  INFO,
  INFORMATION_FLOW,
  ORG_UNIT,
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
