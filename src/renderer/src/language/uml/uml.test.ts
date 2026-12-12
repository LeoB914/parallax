import { beforeEach, describe, expect, it } from 'vitest'
import { execute } from '../../model/commands'
import { makeEdge, makeNode } from '../../model/edits'
import { resetIds } from '../../model/ids'
import { type Attrs, type ModelDocument, type ModelNode, emptyDocument } from '../../model/types'
import { canConnect, inferEdgeType } from './connect'
import { KINDS, MESSAGE, MESSAGE_TYPES, REPLY, TRANSITION, kindOf, nodeTypesOf } from './kinds'
import { umlPack } from './index'
import { ASSOCIATION, CLASS, DEPENDENCY, GENERALIZATION, INTERFACE, NOTE } from './rules'
import {
  ACTION,
  ACTOR,
  FINAL_NODE,
  FRAGMENT,
  INITIAL_NODE,
  LIFELINE,
  LIFELINE_HEAD,
  STATE,
  USE_CASE
} from './shapes-more'
import { validate } from './validate'

beforeEach(() => resetIds())

interface Builder {
  doc: ModelDocument
  add: (n: ModelNode) => ModelNode
  connect: (a: ModelNode, b: ModelNode, type: string, attrs?: Attrs) => void
}

function newBuilder(kind: string): Builder {
  const b: Builder = {
    doc: { ...emptyDocument('uml'), attrs: { diagram: kind } },
    add(n) {
      b.doc = execute(b.doc, { kind: 'createNode', node: n }).doc
      return n
    },
    connect(a, c, type, attrs) {
      b.doc = execute(b.doc, { kind: 'createEdge', edge: makeEdge(type, a.id, c.id, [], attrs ?? {}) }).doc
    }
  }
  return b
}

const node = (type: string, name = '', attrs: Attrs = {}, size = { width: 150, height: 70 }): ModelNode =>
  makeNode({ type, x: 0, y: 0, ...size, attrs: { name, ...attrs } })

describe('diagram types', () => {
  it('uses the class diagram when nothing is given', () => {
    expect(kindOf(emptyDocument('uml')).key).toBe('class')
  })

  it('falls back to the class diagram for an unknown type', () => {
    expect(kindOf({ ...emptyDocument('uml'), attrs: { diagram: 'unfug' } }).key).toBe('class')
  })

  it('every type knows its own palette, and every shape there is drawn', () => {
    for (const kind of KINDS) {
      expect(kind.palette.length).toBeGreaterThan(0)
      for (const group of kind.palette) {
        for (const type of group.types) {
          expect(umlPack.shapes[type], `${kind.key}: ${type}`).toBeDefined()
        }
      }
      // Every edge type of the diagram type must be drawable as well.
      for (const type of kind.edgeTypes) {
        expect(umlPack.edges[type], `${kind.key}: ${type}`).toBeDefined()
      }
      expect(kind.edgeTypes).toContain(kind.defaultEdge)
    }
  })

  it('picks the palette by the document type', () => {
    const sequence = { ...emptyDocument('uml'), attrs: { diagram: 'sequence' } }
    const types = umlPack.paletteGroupsFor!(sequence).flatMap((g) => [...g.types])
    expect(types).toContain(LIFELINE)
    expect(types).not.toContain(CLASS)
  })

  it('offers every type when creating a model', () => {
    const key = (umlPack.documentVariants ?? []).map((v) => v.attrs['diagram'])
    expect(key).toEqual(KINDS.map((k) => k.key))
  })
})

describe('state diagram', () => {
  it('lets no edge lead back into the initial node', () => {
    const b = newBuilder('state')
    const start = b.add(node(INITIAL_NODE))
    const state = b.add(node(STATE, 'Open'))
    expect(canConnect(b.doc, state, start, TRANSITION).ok).toBe(false)
    expect(canConnect(b.doc, start, state, TRANSITION).ok).toBe(true)
  })

  it('lets nothing lead out of the final node', () => {
    const b = newBuilder('state')
    const end = b.add(node(FINAL_NODE))
    const state = b.add(node(STATE, 'Open'))
    expect(canConnect(b.doc, end, state, TRANSITION).ok).toBe(false)
  })

  it('rejects foreign elements', () => {
    const b = newBuilder('state')
    const state = b.add(node(STATE, 'Open'))
    const classNode = b.add(node(CLASS, 'Account'))
    expect(canConnect(b.doc, state, classNode, TRANSITION).ok).toBe(false)
    expect(validate(b.doc).some((p) => p.elementId === classNode.id && p.severity === 'error')).toBe(true)
  })

  it('writes the label as trigger [guard] / effect', () => {
    const b = newBuilder('state')
    const a = b.add(node(STATE, 'Open'))
    const c = b.add(node(STATE, 'Paid'))
    b.connect(a, c, TRANSITION, { trigger: 'payment', guard: 'amount > 0', effect: 'receipt()' })
    const edge = Object.values(b.doc.edges)[0]!
    expect(umlPack.edgeLabel!(edge, b.doc)).toBe('payment [amount > 0] / receipt()')
  })

  it('leaves out what is not set', () => {
    const b = newBuilder('state')
    const a = b.add(node(STATE, 'Open'))
    const c = b.add(node(STATE, 'Paid'))
    b.connect(a, c, TRANSITION, { guard: 'checked' })
    expect(umlPack.edgeLabel!(Object.values(b.doc.edges)[0]!, b.doc)).toBe('[checked]')
  })

  it('allows a transition to the same state', () => {
    const b = newBuilder('state')
    const a = b.add(node(STATE, 'Open'))
    expect(canConnect(b.doc, a, a, TRANSITION).ok).toBe(true)
  })

  it('reports a diagram without an initial node', () => {
    const b = newBuilder('state')
    const a = b.add(node(STATE, 'Open'))
    const c = b.add(node(FINAL_NODE))
    b.connect(a, c, TRANSITION)
    expect(validate(b.doc).some((p) => p.message.includes('No initial node'))).toBe(true)
  })

  it('reports a dead end', () => {
    const b = newBuilder('state')
    const start = b.add(node(INITIAL_NODE))
    const a = b.add(node(STATE, 'Open'))
    b.connect(start, a, TRANSITION)
    expect(validate(b.doc).some((p) => p.elementId === a.id && p.message.includes('Dead end'))).toBe(true)
  })

  it('a complete diagram has no findings', () => {
    const b = newBuilder('state')
    const start = b.add(node(INITIAL_NODE))
    const isOpen = b.add(node(STATE, 'Open'))
    const end = b.add(node(FINAL_NODE))
    b.connect(start, isOpen, TRANSITION)
    b.connect(isOpen, end, TRANSITION, { trigger: 'closed' })
    expect(validate(b.doc)).toEqual([])
  })
})

describe('sequence diagram', () => {
  const line = (name: string, x: number) =>
    makeNode({ type: LIFELINE, x, y: 0, width: 150, height: 400, attrs: { name } })

  it('routes messages horizontally at the drop height', () => {
    const b = newBuilder('sequence')
    const a = b.add(line('customer: Customer', 0))
    const c = b.add(line('kasse: Kasse', 400))
    b.connect(a, c, MESSAGE, { name: 'pay()', y: 200 })
    const edge = Object.values(b.doc.edges)[0]!
    const route = umlPack.routeEdge!(b.doc, edge, { x: 0, y: 0, width: 150, height: 400 }, { x: 400, y: 0, width: 150, height: 400 })!
    expect(route).toHaveLength(2)
    expect(route[0]!.y).toBe(200)
    expect(route[1]!.y).toBe(200)
    expect(route[0]!.x).toBe(75)
    // The edge is shortened at the target by the arrowhead and extended by it.
    expect(route[1]!.x).toBeGreaterThan(475)
  })

  it('keeps the message between head and foot of the lifelines', () => {
    const b = newBuilder('sequence')
    const a = b.add(line('a', 0))
    const c = b.add(line('b', 400))
    b.connect(a, c, MESSAGE, { name: 'x', y: -500 })
    const edge = Object.values(b.doc.edges)[0]!
    const rect = (x: number) => ({ x, y: 0, width: 150, height: 400 })
    const route = umlPack.routeEdge!(b.doc, edge, rect(0), rect(400))!
    expect(route[0]!.y).toBeGreaterThanOrEqual(LIFELINE_HEAD)
    expect(route[0]!.y).toBeLessThan(400)
  })

  it('draws the self-call as a loop', () => {
    const b = newBuilder('sequence')
    const a = b.add(line('a', 0))
    b.connect(a, a, MESSAGE, { name: 'pruefen()', y: 150 })
    const edge = Object.values(b.doc.edges)[0]!
    const rect = { x: 0, y: 0, width: 150, height: 400 }
    const route = umlPack.routeEdge!(b.doc, edge, rect, rect)!
    expect(route).toHaveLength(4)
    expect(route[1]!.x).toBeGreaterThan(route[0]!.x)
    expect(route[3]!.y).toBeGreaterThan(route[0]!.y)
  })

  it('remembers the height when dragging', () => {
    const doc = { ...emptyDocument('uml'), attrs: { diagram: 'sequence' } }
    const a = node(LIFELINE, 'a')
    expect(umlPack.onConnect!(doc, a, a, { x: 10, y: 187.4 })).toEqual({ y: 187 })
  })

  it('remembers nothing in other types', () => {
    const doc = { ...emptyDocument('uml'), attrs: { diagram: 'class' } }
    const a = node(CLASS, 'A')
    expect(umlPack.onConnect!(doc, a, a, { x: 10, y: 187 })).toEqual({})
  })

  it('allows only messages', () => {
    const b = newBuilder('sequence')
    const a = b.add(line('a', 0))
    const c = b.add(line('b', 400))
    for (const type of MESSAGE_TYPES) expect(canConnect(b.doc, a, c, type).ok).toBe(true)
    expect(canConnect(b.doc, a, c, GENERALIZATION).ok).toBe(false)
  })

  it('allows the self-call but no self-creation', () => {
    const b = newBuilder('sequence')
    const a = b.add(line('a', 0))
    expect(canConnect(b.doc, a, a, MESSAGE).ok).toBe(true)
    expect(canConnect(b.doc, a, a, 'uml:CreateMessage').ok).toBe(false)
  })

  it('a fragment receives no message', () => {
    const b = newBuilder('sequence')
    const a = b.add(line('a', 0))
    const f = b.add(node(FRAGMENT, '', { operator: 'alt' }))
    expect(canConnect(b.doc, a, f, MESSAGE).ok).toBe(false)
  })

  it('puts the number before the name', () => {
    const b = newBuilder('sequence')
    const a = b.add(line('a', 0))
    const c = b.add(line('b', 400))
    b.connect(a, c, REPLY, { name: 'amount', sequence: '1.2' })
    expect(umlPack.edgeLabel!(Object.values(b.doc.edges)[0]!, b.doc)).toBe('1.2: amount')
  })
})

describe('use case diagram', () => {
  it('connects actor and use case', () => {
    const b = newBuilder('usecase')
    const actor = b.add(node(ACTOR, 'Customer'))
    const fall = b.add(node(USE_CASE, 'Order'))
    expect(canConnect(b.doc, actor, fall, ASSOCIATION).ok).toBe(true)
  })

  it('does not let two actors associate', () => {
    const b = newBuilder('usecase')
    const a = b.add(node(ACTOR, 'Customer'))
    const c = b.add(node(ACTOR, 'Lager'))
    expect(canConnect(b.doc, a, c, ASSOCIATION).ok).toBe(false)
    // Inheritance between actors, on the other hand, is allowed.
    expect(canConnect(b.doc, a, c, GENERALIZATION).ok).toBe(true)
  })

  it('reports a use case without an actor', () => {
    const b = newBuilder('usecase')
    const fall = b.add(node(USE_CASE, 'Order'))
    expect(validate(b.doc).some((p) => p.elementId === fall.id && p.message.includes('No actor'))).toBe(true)
  })

  it('suggests «include» between two use cases', () => {
    const b = newBuilder('usecase')
    const a = b.add(node(USE_CASE, 'Order'))
    const c = b.add(node(USE_CASE, 'Log in'))
    expect(inferEdgeType(b.doc, a, c)).toBe('uml:Include')
    expect(umlPack.edgeLabel!(makeEdge('uml:Include', a.id, c.id, [], {}), b.doc)).toBe('«include»')
  })
})

describe('class diagram stays untouched', () => {
  it('still checks inheritance', () => {
    const b = newBuilder('class')
    const classNode = b.add(node(CLASS, 'Account'))
    const intersection = b.add(node(INTERFACE, 'Payable'))
    expect(canConnect(b.doc, classNode, intersection, GENERALIZATION).ok).toBe(false)
    expect(canConnect(b.doc, classNode, intersection, 'uml:Realization').ok).toBe(true)
  })

  it('attaches notes via the dashed line', () => {
    const b = newBuilder('class')
    const classNode = b.add(node(CLASS, 'Account'))
    const note = b.add(node(NOTE, 'Note'))
    expect(canConnect(b.doc, note, classNode, DEPENDENCY).ok).toBe(true)
    expect(canConnect(b.doc, note, classNode, ASSOCIATION).ok).toBe(false)
  })

  it('shows multiplicities only where they belong', () => {
    const edge = makeEdge(ASSOCIATION, 'a', 'b', [], { sourceMultiplicity: '1', targetMultiplicity: '0..*' })
    const classNode = { ...emptyDocument('uml'), attrs: { diagram: 'class' } }
    const state = { ...emptyDocument('uml'), attrs: { diagram: 'state' } }
    expect(umlPack.edgeEndLabels!(edge, classNode)).toEqual({ start: '1', end: '0..*' })
    expect(umlPack.edgeEndLabels!(edge, state)).toEqual({})
  })
})

describe('activity diagram', () => {
  it('knows only its own nodes', () => {
    const allowed = nodeTypesOf(KINDS.find((k) => k.key === 'activity')!)
    expect(allowed.has(ACTION)).toBe(true)
    expect(allowed.has(STATE)).toBe(false)
  })

  it('connects actions via transitions', () => {
    const b = newBuilder('activity')
    const a = b.add(node(ACTION, 'Check'))
    const c = b.add(node(ACTION, 'Book'))
    expect(canConnect(b.doc, a, c, TRANSITION).ok).toBe(true)
    expect(canConnect(b.doc, a, c, ASSOCIATION).ok).toBe(false)
  })
})
