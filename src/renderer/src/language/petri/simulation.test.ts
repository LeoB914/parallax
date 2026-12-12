import { beforeEach, describe, expect, it } from 'vitest'
import { execute } from '../../model/commands'
import { makeEdge, makeNode } from '../../model/edits'
import { resetIds } from '../../model/ids'
import { type Attrs, type ModelDocument, type ModelNode, emptyDocument } from '../../model/types'
import { ARC, PLACE, TRANSITION, canConnect, validate } from './rules'
import { enabledTransitions, fire, initialMarking, isDeadlocked, isEnabled, totalTokens } from './simulation'

beforeEach(() => resetIds())

const place = (tokens = 0, attrs: Attrs = {}): ModelNode =>
  makeNode({ type: PLACE, x: 0, y: 0, width: 46, height: 46, attrs: { tokens, ...attrs } })
const transition = (): ModelNode => makeNode({ type: TRANSITION, x: 0, y: 0, width: 46, height: 46 })

function net(nodes: ModelNode[], edges: [ModelNode, ModelNode, Attrs?][]): ModelDocument {
  let doc = emptyDocument('petri')
  for (const node of nodes) doc = execute(doc, { kind: 'createNode', node }).doc
  for (const [a, b, attrs] of edges) {
    doc = execute(doc, { kind: 'createEdge', edge: makeEdge(ARC, a.id, b.id, [], attrs ?? {}) }).doc
  }
  return doc
}

describe('bipartite structure', () => {
  it('forbids arcs between two places', () => {
    const a = place()
    const b = place()
    const verdict = canConnect(net([a, b], []), a, b)
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toMatch(/transition/)
  })

  it('forbids arcs between two transitions', () => {
    const a = transition()
    const b = transition()
    expect(canConnect(net([a, b], []), a, b).reason).toMatch(/place/)
  })

  it('allows both directions between place and transition', () => {
    const s = place()
    const t = transition()
    const doc = net([s, t], [])
    expect(canConnect(doc, s, t).ok).toBe(true)
    expect(canConnect(doc, t, s).ok).toBe(true)
  })
})

describe('enabling', () => {
  it('fires only when all inputs hold enough tokens', () => {
    const p1 = place(1)
    const p2 = place(0)
    const t = transition()
    const p3 = place(0)
    const doc = net([p1, p2, t, p3], [[p1, t], [p2, t], [t, p3]])
    expect(isEnabled(doc, initialMarking(doc), t.id)).toBe(false)

    const withToken = { ...initialMarking(doc), [p2.id]: 1 }
    expect(isEnabled(doc, withToken, t.id)).toBe(true)
  })

  it('respects the arc weight', () => {
    const p = place(2)
    const t = transition()
    const q = place(0)
    const doc = net([p, t, q], [[p, t, { weight: 3 }], [t, q]])
    expect(isEnabled(doc, initialMarking(doc), t.id)).toBe(false)
    expect(isEnabled(doc, { ...initialMarking(doc), [p.id]: 3 }, t.id)).toBe(true)
  })

  it('respects the capacity of the output place', () => {
    const p = place(1)
    const t = transition()
    const q = place(2, { capacity: 2 })
    const doc = net([p, t, q], [[p, t], [t, q]])
    expect(isEnabled(doc, initialMarking(doc), t.id)).toBe(false)
    expect(isEnabled(doc, { ...initialMarking(doc), [q.id]: 1 }, t.id)).toBe(true)
  })

  it('inverts the condition for inhibitor arcs', () => {
    // Fires only while the place is empty.
    const guard = place(0)
    const start = place(1)
    const t = transition()
    const target = place(0)
    const doc = net([guard, start, t, target], [[guard, t, { inhibitor: true }], [start, t], [t, target]])
    expect(isEnabled(doc, initialMarking(doc), t.id)).toBe(true)
    expect(isEnabled(doc, { ...initialMarking(doc), [guard.id]: 1 }, t.id)).toBe(false)
  })
})

describe('firing', () => {
  it('takes tokens from the input and puts them on the output', () => {
    const p = place(1)
    const t = transition()
    const q = place(0)
    const doc = net([p, t, q], [[p, t], [t, q]])
    const after = fire(doc, initialMarking(doc), t.id)
    expect(after[p.id]).toBe(0)
    expect(after[q.id]).toBe(1)
  })

  it('applies weights on both sides', () => {
    const p = place(4)
    const t = transition()
    const q = place(0)
    const doc = net([p, t, q], [[p, t, { weight: 3 }], [t, q, { weight: 2 }]])
    const after = fire(doc, initialMarking(doc), t.id)
    expect(after[p.id]).toBe(1)
    expect(after[q.id]).toBe(2)
  })

  it('takes no tokens via inhibitor arcs', () => {
    const guard = place(0)
    const start = place(1)
    const t = transition()
    const target = place(0)
    const doc = net([guard, start, t, target], [[guard, t, { inhibitor: true }], [start, t], [t, target]])
    const after = fire(doc, initialMarking(doc), t.id)
    expect(after[guard.id]).toBe(0)
    expect(after[start.id]).toBe(0)
    expect(after[target.id]).toBe(1)
  })

  it('a transition that is not enabled leaves the state unchanged', () => {
    const p = place(0)
    const t = transition()
    const q = place(0)
    const doc = net([p, t, q], [[p, t], [t, q]])
    const before = initialMarking(doc)
    expect(fire(doc, before, t.id)).toBe(before)
  })
})

describe('mutual exclusion', () => {
  // The classic textbook example: two processes, one resource.
  // If the net is correct, never more than one can be in the critical section.
  function mutex() {
    const readyA = place(1)
    const readyB = place(1)
    const middle = place(1)
    const critA = place(0)
    const critB = place(0)
    const enterA = transition()
    const enterB = transition()
    const leaveA = transition()
    const leaveB = transition()
    const doc = net(
      [readyA, readyB, middle, critA, critB, enterA, enterB, leaveA, leaveB],
      [
        [readyA, enterA], [middle, enterA], [enterA, critA],
        [critA, leaveA], [leaveA, readyA], [leaveA, middle],
        [readyB, enterB], [middle, enterB], [enterB, critB],
        [critB, leaveB], [leaveB, readyB], [leaveB, middle]
      ]
    )
    return { doc, readyA, middle, critA, critB, enterA, enterB, leaveA }
  }

  it('lets both processes enter at the start', () => {
    const { doc, enterA, enterB } = mutex()
    const ready = enabledTransitions(doc, initialMarking(doc))
    expect(ready).toContain(enterA.id)
    expect(ready).toContain(enterB.id)
  })

  it('excludes the second process once the first has entered', () => {
    const { doc, enterA, enterB, critA, critB } = mutex()
    const after = fire(doc, initialMarking(doc), enterA.id)
    expect(after[critA.id]).toBe(1)
    expect(after[critB.id]).toBe(0)
    expect(enabledTransitions(doc, after)).not.toContain(enterB.id)
  })

  it('releases the resource on leaving', () => {
    const { doc, enterA, leaveA, enterB } = mutex()
    let m = fire(doc, initialMarking(doc), enterA.id)
    m = fire(doc, m, leaveA.id)
    expect(enabledTransitions(doc, m)).toContain(enterB.id)
  })

  // The total number of tokens is *not* preserved in a Petri net -- "enter"
  // consumes two tokens and produces one. What is preserved is the net's place
  // invariant, and that is exactly what carries the safety statement.
  it('keeps the invariant resource + critical sections = 1 over many firings', () => {
    const { doc, middle, critA, critB } = mutex()
    let m = initialMarking(doc)
    let steps = 0
    for (let i = 0; i < 60; i++) {
      const invariant = (m[middle.id] ?? 0) + (m[critA.id] ?? 0) + (m[critB.id] ?? 0)
      expect(invariant, `after ${steps} firings`).toBe(1)
      // And the actual guarantee: never both in the section at the same time.
      expect((m[critA.id] ?? 0) + (m[critB.id] ?? 0)).toBeLessThanOrEqual(1)

      const ready = enabledTransitions(doc, m)
      if (ready.length === 0) break
      m = fire(doc, m, ready[i % ready.length]!)
      steps += 1
    }
    // Mutual exclusion does not deadlock -- it always goes on.
    expect(steps).toBe(60)
  })

  it('leaves the tokens of a pure state machine unchanged', () => {
    // Only when every transition has exactly one input and one output is the
    // number of tokens actually preserved.
    const a = place(1)
    const t1 = transition()
    const b = place(0)
    const t2 = transition()
    const doc = net([a, t1, b, t2], [[a, t1], [t1, b], [b, t2], [t2, a]])
    let m = initialMarking(doc)
    for (let i = 0; i < 10; i++) {
      const ready = enabledTransitions(doc, m)
      m = fire(doc, m, ready[0]!)
      expect(totalTokens(m)).toBe(1)
    }
  })
})

describe('deadlock', () => {
  it('detects a net in which nothing can fire', () => {
    const p = place(1)
    const t = transition()
    const q = place(0)
    const doc = net([p, t, q], [[p, t], [t, q]])
    let m = initialMarking(doc)
    expect(isDeadlocked(doc, m)).toBe(false)
    m = fire(doc, m, t.id)
    expect(isDeadlocked(doc, m)).toBe(true)
  })
})

describe('validation', () => {
  it('reports an initial marking above the capacity', () => {
    const p = place(5, { capacity: 3 })
    const t = transition()
    const doc = net([p, t], [[p, t]])
    expect(validate(doc).some((x) => /capacity/.test(x.message))).toBe(true)
  })

  it('warns about transitions without input or output', () => {
    const p = place(0)
    const t = transition()
    const doc = net([p, t], [[t, p]])
    expect(validate(doc).some((x) => /without input/.test(x.message))).toBe(true)
  })

  it('accepts a proper net without errors', () => {
    const p = place(1)
    const t = transition()
    const q = place(0)
    const doc = net([p, t, q], [[p, t], [t, q]])
    expect(validate(doc).filter((x) => x.severity === 'error')).toHaveLength(0)
  })
})
