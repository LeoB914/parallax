import { beforeEach, describe, expect, it } from 'vitest'
import { execute } from '../../model/commands'
import { makeEdge, makeNode } from '../../model/edits'
import { resetIds } from '../../model/ids'
import { type ModelDocument, type ModelNode, emptyDocument } from '../../model/types'
import { AND, CONTROL_FLOW, EVENT, FUNCTION, OR, PATH, XOR } from '../epc/rules'
import { PLACE, TRANSITION, validate as validatePetri } from '../petri/rules'
import { enabledTransitions, fire, initialMarking, isDeadlocked } from '../petri/simulation'
import { epcToPetri } from './epc-to-petri'

beforeEach(() => resetIds())

let x = 0
const node = (type: string, name: string): ModelNode => {
  x += 160
  return makeNode({ type, x, y: 0, width: 140, height: 60, attrs: { name } })
}

function epc(nodes: ModelNode[], edges: [ModelNode, ModelNode][]): ModelDocument {
  let doc = emptyDocument('epc')
  for (const n of nodes) doc = execute(doc, { kind: 'createNode', node: n }).doc
  for (const [a, b] of edges) {
    doc = execute(doc, { kind: 'createEdge', edge: makeEdge(CONTROL_FLOW, a.id, b.id) }).doc
  }
  return doc
}

const places = (doc: ModelDocument) => Object.values(doc.nodes).filter((n) => n.type === PLACE)
const transitions = (doc: ModelDocument) => Object.values(doc.nodes).filter((n) => n.type === TRANSITION)
const nameOf = (doc: ModelDocument, id: string) => doc.nodes[id]?.attrs['name']

describe('basic mapping', () => {
  it('turns events into places and functions into transitions', () => {
    const e1 = node(EVENT, 'Order received')
    const f = node(FUNCTION, 'Check order')
    const e2 = node(EVENT, 'Order checked')
    const { document, warnings } = epcToPetri(epc([e1, f, e2], [[e1, f], [f, e2]]), 'Test')

    expect(warnings).toHaveLength(0)
    expect(places(document)).toHaveLength(2)
    expect(transitions(document)).toHaveLength(1)
    expect(Object.keys(document.edges)).toHaveLength(2)
  })

  it('puts the initial token on the start event', () => {
    const e1 = node(EVENT, 'Start')
    const f = node(FUNCTION, 'Tun')
    const e2 = node(EVENT, 'End')
    const { document } = epcToPetri(epc([e1, f, e2], [[e1, f], [f, e2]]), 'Test')

    const marking = initialMarking(document)
    const startPlace = places(document).find((s) => s.attrs['name'] === 'Start')!
    const endPlace = places(document).find((s) => s.attrs['name'] === 'End')!
    expect(marking[startPlace.id]).toBe(1)
    expect(marking[endPlace.id]).toBe(0)
  })

  it('produces a net that passes validation without errors', () => {
    const e1 = node(EVENT, 'Start')
    const f = node(FUNCTION, 'Tun')
    const e2 = node(EVENT, 'End')
    const { document } = epcToPetri(epc([e1, f, e2], [[e1, f], [f, e2]]), 'Test')
    expect(validatePetri(document).filter((p) => p.severity === 'error')).toHaveLength(0)
  })

  it('produces a net that can actually fire', () => {
    const e1 = node(EVENT, 'Start')
    const f = node(FUNCTION, 'Tun')
    const e2 = node(EVENT, 'End')
    const { document } = epcToPetri(epc([e1, f, e2], [[e1, f], [f, e2]]), 'Test')

    let m = initialMarking(document)
    const ready = enabledTransitions(document, m)
    expect(ready).toHaveLength(1)
    m = fire(document, m, ready[0]!)
    const end = places(document).find((s) => s.attrs['name'] === 'End')!
    expect(m[end.id]).toBe(1)
    expect(isDeadlocked(document, m)).toBe(true)
  })

  it('lets a process interface at the start fire exactly once', () => {
    const from = node(PATH, 'Ordering')
    const e1 = node(EVENT, 'Order placed')
    const f = node(FUNCTION, 'Ship')
    const e2 = node(EVENT, 'Shipped')
    const { document } = epcToPetri(epc([from, e1, f, e2], [[from, e1], [e1, f], [f, e2]]), 'Test')

    let m = initialMarking(document)
    for (let step = 0; step < 2; step++) m = fire(document, m, enabledTransitions(document, m)[0]!)
    expect(isDeadlocked(document, m)).toBe(true)
    const end = places(document).find((s) => s.attrs['name'] === 'Shipped')!
    expect(m[end.id]).toBe(1)
  })
})

describe('connectors', () => {
  /** Function -> XOR -> two events: the function must not choose by itself. */
  function xorAfterFunction() {
    const start = node(EVENT, 'Start')
    const f = node(FUNCTION, 'Check')
    const k = node(XOR, '')
    const eA = node(EVENT, 'A')
    const eB = node(EVENT, 'B')
    return {
      doc: epc([start, f, k, eA, eB], [[start, f], [f, k], [k, eA], [k, eB]]),
      eA,
      eB
    }
  }

  it('inserts a place with silent transitions for a choice after a function', () => {
    const { doc } = xorAfterFunction()
    const { document, warnings } = epcToPetri(doc, 'Test')
    expect(warnings).toHaveLength(0)
    // Two silent transitions in addition to the function.
    expect(transitions(document)).toHaveLength(3)
    expect(validatePetri(document).filter((p) => p.severity === 'error')).toHaveLength(0)
  })

  it('allows exactly one branch after the choice', () => {
    const { doc } = xorAfterFunction()
    const { document } = epcToPetri(doc, 'Test')
    let m = initialMarking(document)

    // Fire the function first.
    m = fire(document, m, enabledTransitions(document, m)[0]!)
    // Then both silent transitions are enabled -- the choice.
    const selection = enabledTransitions(document, m)
    expect(selection).toHaveLength(2)

    m = fire(document, m, selection[0]!)
    const a = places(document).find((s) => s.attrs['name'] === 'A')!
    const b = places(document).find((s) => s.attrs['name'] === 'B')!
    // Exactly one of the two branches now holds a token.
    expect((m[a.id] ?? 0) + (m[b.id] ?? 0)).toBe(1)
    expect(isDeadlocked(document, m)).toBe(true)
  })

  it('resolves a parallel split after a function without extras', () => {
    const start = node(EVENT, 'Start')
    const f = node(FUNCTION, 'Check')
    const k = node(AND, '')
    const eA = node(EVENT, 'A')
    const eB = node(EVENT, 'B')
    const doc = epc([start, f, k, eA, eB], [[start, f], [f, k], [k, eA], [k, eB]])
    const { document, warnings } = epcToPetri(doc, 'Test')

    expect(warnings).toHaveLength(0)
    // No silent transition needed: a transition with two output places already
    // is a parallel split.
    expect(transitions(document)).toHaveLength(1)

    let m = initialMarking(document)
    m = fire(document, m, enabledTransitions(document, m)[0]!)
    const a = places(document).find((s) => s.attrs['name'] === 'A')!
    const b = places(document).find((s) => s.attrs['name'] === 'B')!
    // Both branches hold a token.
    expect(m[a.id]).toBe(1)
    expect(m[b.id]).toBe(1)
  })

  it('inserts a silent transition for a parallel split after an event', () => {
    const start = node(EVENT, 'Start')
    const k = node(AND, '')
    const fA = node(FUNCTION, 'A')
    const fB = node(FUNCTION, 'B')
    const doc = epc([start, k, fA, fB], [[start, k], [k, fA], [k, fB]])
    const { document } = epcToPetri(doc, 'Test')

    // Two functions plus one silent transition.
    expect(transitions(document)).toHaveLength(3)
    let m = initialMarking(document)
    // At first only the silent transition is enabled.
    const first = enabledTransitions(document, m)
    expect(first).toHaveLength(1)
    expect(String(nameOf(document, first[0]!))).toMatch(/^τ/)
    m = fire(document, m, first[0]!)
    // Then both functions -- the parallel split.
    expect(enabledTransitions(document, m)).toHaveLength(2)
  })

  it('joins several events via AND without extras', () => {
    const e1 = node(EVENT, 'A')
    const e2 = node(EVENT, 'B')
    const k = node(AND, '')
    const f = node(FUNCTION, 'Next')
    const doc = epc([e1, e2, k, f], [[e1, k], [e2, k], [k, f]])
    const { document } = epcToPetri(doc, 'Test')

    expect(transitions(document)).toHaveLength(1)
    // Both start places hold a token, the transition waits for both.
    const m = initialMarking(document)
    expect(enabledTransitions(document, m)).toHaveLength(1)
  })
})

describe('limits of the translation', () => {
  it('reports OR connectors as not exactly mappable', () => {
    const start = node(EVENT, 'Start')
    const f = node(FUNCTION, 'Check')
    const k = node(OR, 'Or')
    const eA = node(EVENT, 'A')
    const eB = node(EVENT, 'B')
    const doc = epc([start, f, k, eA, eB], [[start, f], [f, k], [k, eA], [k, eB]])
    const { warnings } = epcToPetri(doc, 'Test')
    expect(warnings.join(' ')).toMatch(/OR connector/)
  })

  it('reports chained connectors', () => {
    const start = node(EVENT, 'Start')
    const k1 = node(AND, 'K1')
    const k2 = node(XOR, 'K2')
    const f = node(FUNCTION, 'F')
    const doc = epc([start, k1, k2, f], [[start, k1], [k1, k2], [k2, f]])
    const { warnings } = epcToPetri(doc, 'Test')
    expect(warnings.join(' ')).toMatch(/Chained connectors|another connector/)
  })
})
