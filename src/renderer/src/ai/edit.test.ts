import { beforeEach, describe, expect, it } from 'vitest'
import { packFor } from '../language/registry'
import { ARC, PLACE, TRANSITION } from '../language/petri/rules'
import { execute } from '../model/commands'
import { commit, initialState, undo } from '../model/history'
import { resetIds } from '../model/ids'
import { emptyDocument } from '../model/types'
import { type AiOperation, applyOperations, describeLanguage, normalizeOperation, snapshot } from './edit'

beforeEach(() => resetIds())

const pack = packFor('petri')

const op = (partial: Partial<AiOperation> & Pick<AiOperation, 'op'>): AiOperation => ({
  ref: null,
  id: null,
  type: null,
  variant: null,
  label: null,
  x: null,
  y: null,
  source: null,
  target: null,
  ...partial
})

describe('AI operations', () => {
  it('creates nodes and connects them via ref names', () => {
    const { command, warnings } = applyOperations(emptyDocument('petri'), pack, [
      op({ op: 'add_node', ref: 'p', type: PLACE, label: 'Ready', x: 0, y: 0 }),
      op({ op: 'add_node', ref: 't', type: TRANSITION, label: 'Start', x: 120, y: 0 }),
      op({ op: 'add_edge', source: 'p', target: 't' })
    ])
    expect(warnings).toEqual([])
    const doc = execute(emptyDocument('petri'), command!).doc
    const node = Object.values(doc.nodes)
    expect(node.map((n) => n.attrs['name'])).toEqual(['Ready', 'Start'])
    expect(Object.values(doc.edges)[0]?.type).toBe(ARC)
  })

  it('skips invalid steps with a warning instead of discarding everything', () => {
    const { command, warnings } = applyOperations(emptyDocument('petri'), pack, [
      op({ op: 'add_node', ref: 'a', type: PLACE, x: 0, y: 0 }),
      op({ op: 'add_node', ref: 'b', type: PLACE, x: 100, y: 0 }),
      op({ op: 'add_edge', source: 'a', target: 'b' }),
      op({ op: 'add_node', type: 'bpmn:Task', x: 0, y: 0 }),
      op({ op: 'delete', id: 'does-not-exist' })
    ])
    expect(warnings).toHaveLength(3)
    expect(warnings[0]).toMatch(/^Step 3/)
    const doc = execute(emptyDocument('petri'), command!).doc
    expect(Object.keys(doc.nodes)).toHaveLength(2)
    expect(Object.keys(doc.edges)).toHaveLength(0)
  })

  it('changes, moves and deletes existing elements', () => {
    const start = execute(
      emptyDocument('petri'),
      applyOperations(emptyDocument('petri'), pack, [
        op({ op: 'add_node', ref: 'p', type: PLACE, x: 0, y: 0 }),
        op({ op: 'add_node', ref: 't', type: TRANSITION, x: 100, y: 0 }),
        op({ op: 'add_edge', source: 'p', target: 't' })
      ]).command!
    ).doc
    const [p, t] = start.nodeOrder
    const { command, warnings } = applyOperations(start, pack, [
      op({ op: 'update', id: p!, label: 'New' }),
      op({ op: 'move', id: p!, x: 40, y: 80 }),
      op({ op: 'delete', id: t! })
    ])
    expect(warnings).toEqual([])
    const doc = execute(start, command!).doc
    expect(doc.nodes[p!]).toMatchObject({ x: 40, y: 80, attrs: { name: 'New' } })
    expect(doc.nodes[t!]).toBeUndefined()
    // The edge is attached to the deleted node and has to go along.
    expect(Object.keys(doc.edges)).toHaveLength(0)
  })

  it('forms a single undo step', () => {
    const { command } = applyOperations(emptyDocument('petri'), pack, [
      op({ op: 'add_node', type: PLACE, x: 0, y: 0 }),
      op({ op: 'add_node', type: TRANSITION, x: 100, y: 0 })
    ])
    const after = commit(initialState(emptyDocument('petri')), command!, 'KI')
    expect(Object.keys(after.doc.nodes)).toHaveLength(2)
    expect(Object.keys(undo(after).doc.nodes)).toHaveLength(0)
  })

  it('returns no command when nothing can be executed', () => {
    expect(applyOperations(emptyDocument('petri'), pack, []).command).toBeNull()
  })
})

describe('placement as on the canvas', () => {
  const bpmn = packFor('bpmn')
  const build = (ops: AiOperation[]) =>
    execute(emptyDocument('bpmn'), applyOperations(emptyDocument('bpmn'), bpmn, ops).command!).doc

  it('puts elements into the pool they land in', () => {
    const doc = build([
      op({ op: 'add_node', ref: 'pool', type: 'bpmn:Participant', x: 0, y: 0 }),
      op({ op: 'add_node', ref: 'a', type: 'bpmn:Task', x: 100, y: 40 })
    ])
    const [pool, task] = doc.nodeOrder.map((id) => doc.nodes[id]!)
    expect(pool!.type).toBe('bpmn:Participant')
    expect(task!.parent).toBe(pool!.id)
  })

  it('attaches a boundary event to the activity it lands on', () => {
    const doc = build([
      op({ op: 'add_node', type: 'bpmn:Task', x: 0, y: 0 }),
      op({ op: 'add_node', type: 'bpmn:BoundaryEvent', x: 30, y: 60 })
    ])
    const [task, boundary] = doc.nodeOrder.map((id) => doc.nodes[id]!)
    expect(boundary!.attachedTo).toBe(task!.id)
  })

  it('re-parents after moving', () => {
    const start = build([
      op({ op: 'add_node', type: 'bpmn:Participant', x: 0, y: 0 }),
      op({ op: 'add_node', type: 'bpmn:Task', x: 100, y: 40 })
    ])
    const task = start.nodeOrder[1]!
    const { command } = applyOperations(start, bpmn, [op({ op: 'move', id: task, x: 2000, y: 2000 })])
    expect(execute(start, command!).doc.nodes[task]!.parent).toBeNull()
  })
})

describe('variants and new ids', () => {
  const bpmn = packFor('bpmn')

  it('sets the variant of a type, e.g. a message start event', () => {
    const variant = describeLanguage(bpmn).node_types.find((t) => t.type === 'bpmn:StartEvent')!.variants!
    const message = variant.find((v) => v.label.startsWith('Message'))!
    const { command, warnings } = applyOperations(emptyDocument('bpmn'), bpmn, [
      op({ op: 'add_node', type: 'bpmn:StartEvent', variant: message.key, x: 0, y: 0 })
    ])
    expect(warnings).toEqual([])
    const doc = execute(emptyDocument('bpmn'), command!).doc
    expect(Object.values(doc.nodes)[0]!.attrs['eventDefinition']).toBe('message')
  })

  it('rejects unknown variants and edge types', () => {
    const { warnings } = applyOperations(emptyDocument('bpmn'), bpmn, [
      op({ op: 'add_node', ref: 'a', type: 'bpmn:StartEvent', variant: 'does-not-exist', x: 0, y: 0 }),
      op({ op: 'add_node', ref: 'b', type: 'bpmn:Task', x: 100, y: 0 }),
      op({ op: 'add_node', ref: 'c', type: 'bpmn:Task', x: 300, y: 0 }),
      op({ op: 'add_edge', source: 'b', target: 'c', type: 'bpmn:Invented' })
    ])
    expect(warnings).toHaveLength(2)
  })

  it('reports the ids of new elements by ref', () => {
    const { created } = applyOperations(emptyDocument('petri'), pack, [
      op({ op: 'add_node', ref: 'p', type: PLACE, x: 0, y: 0 }),
      op({ op: 'add_node', ref: 't', type: TRANSITION, x: 100, y: 0 }),
      op({ op: 'add_edge', ref: 'k', source: 'p', target: 't' }),
      op({ op: 'add_node', ref: 'weg', type: PLACE, x: 300, y: 0 }),
      op({ op: 'delete', id: 'weg' })
    ])
    expect(Object.keys(created).sort()).toEqual(['k', 'p', 't'])
  })
})

describe('external interface', () => {
  it('turns incomplete operations into clean ones without deleting labels', () => {
    expect(normalizeOperation({ op: 'update', id: 'n_1', x: '12', extra: true })).toEqual(
      op({ op: 'update', id: 'n_1' })
    )
    expect(normalizeOperation(null).op).toBe('')
  })

  it('describes language and model', () => {
    expect(describeLanguage(pack).node_types.map((t) => t.type)).toContain(PLACE)
    const doc = execute(
      emptyDocument('petri'),
      applyOperations(emptyDocument('petri'), pack, [op({ op: 'add_node', type: PLACE, label: 'Lager', x: 0, y: 0 })])
        .command!
    ).doc
    expect(snapshot(doc).nodes[0]).toMatchObject({ type: PLACE, label: 'Lager', x: 0, y: 0 })
  })
})
