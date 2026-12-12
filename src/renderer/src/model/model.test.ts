import { beforeEach, describe, expect, it } from 'vitest'
import { type Command, ModelError, execute } from './commands'
import { deleteElements, expandDependents, makeEdge, makeNode, moveNodes } from './edits'
import { canRedo, canUndo, commit, initialState, redo, undo, undoLabel } from './history'
import { resetIds } from './ids'
import { type ModelDocument, emptyDocument } from './types'

/**
 * A document with exactly the structure BPMN enforces:
 * a subprocess containing a task, a boundary event attached to it and
 * edges across the levels.
 *
 *   start ──▶ [ subprocess (contains task) ] ──▶ end
 *                                 ▲
 *                          boundary event (attached)
 */
function fixture(): ModelDocument {
  let doc = emptyDocument('bpmn')
  const nodes = [
    makeNode({ type: 'bpmn:StartEvent', x: 0, y: 0, width: 36, height: 36 }),
    makeNode({ type: 'bpmn:SubProcess', x: 100, y: -40, width: 200, height: 120 }),
    makeNode({ type: 'bpmn:Task', x: 130, y: 0, width: 100, height: 80 }),
    makeNode({ type: 'bpmn:BoundaryEvent', x: 210, y: 66, width: 36, height: 36 }),
    makeNode({ type: 'bpmn:EndEvent', x: 360, y: 0, width: 36, height: 36 })
  ]
  const [start, sub, task, boundary, end] = nodes
  // Nesting and attachment
  nodes[2] = { ...task!, parent: sub!.id }
  nodes[3] = { ...boundary!, parent: sub!.id, attachedTo: task!.id }

  for (const node of nodes) doc = execute(doc, { kind: 'createNode', node }).doc
  for (const edge of [
    makeEdge('bpmn:SequenceFlow', start!.id, sub!.id),
    makeEdge('bpmn:SequenceFlow', sub!.id, end!.id)
  ]) {
    doc = execute(doc, { kind: 'createEdge', edge }).doc
  }
  return doc
}

const ids = { start: 'n_1', sub: 'n_2', task: 'n_3', boundary: 'n_4', end: 'n_5', flow1: 'e_6', flow2: 'e_7' }

beforeEach(() => resetIds())

describe('reversibility — every command', () => {
  // The most important test of the whole core: whatever cannot be rolled back
  // exactly must not exist as a command in the first place.
  const cases: { name: string; build: (doc: ModelDocument) => Command }[] = [
    { name: 'createNode', build: () => ({ kind: 'createNode', node: makeNode({ type: 'bpmn:Task', x: 5, y: 5, width: 100, height: 80 }) }) },
    { name: 'deleteNode', build: () => ({ kind: 'deleteNode', id: ids.boundary }) },
    { name: 'createEdge', build: () => ({ kind: 'createEdge', edge: makeEdge('bpmn:SequenceFlow', ids.start, ids.end) }) },
    { name: 'deleteEdge', build: () => ({ kind: 'deleteEdge', id: ids.flow1 }) },
    { name: 'moveNodes', build: () => ({ kind: 'moveNodes', ids: [ids.task, ids.end], dx: 17, dy: -9 }) },
    { name: 'resizeNode', build: () => ({ kind: 'resizeNode', id: ids.sub, rect: { x: 90, y: -50, width: 260, height: 160 } }) },
    { name: 'setAttrs (setzen)', build: () => ({ kind: 'setAttrs', id: ids.task, attrs: { name: 'Check' } }) },
    { name: 'setParent', build: () => ({ kind: 'setParent', id: ids.start, parent: ids.sub }) },
    { name: 'setAttachment', build: () => ({ kind: 'setAttachment', id: ids.boundary, attachedTo: null }) },
    { name: 'setWaypoints', build: () => ({ kind: 'setWaypoints', id: ids.flow1, waypoints: [{ x: 50, y: 50 }] }) },
    { name: 'reorderNode', build: () => ({ kind: 'reorderNode', id: ids.sub, index: 0 }) },
    { name: 'setType (Kante)', build: () => ({ kind: 'setType', id: ids.flow1, type: 'bpmn:MessageFlow' }) },
    { name: 'setType (Knoten)', build: () => ({ kind: 'setType', id: ids.task, type: 'bpmn:UserTask' }) },
    { name: 'setDocumentAttrs', build: () => ({ kind: 'setDocumentAttrs', attrs: { notation: 'minmax' } }) },
    { name: 'batch', build: () => ({ kind: 'batch', commands: [
      { kind: 'moveNodes', ids: [ids.task], dx: 10, dy: 10 },
      { kind: 'setAttrs', id: ids.task, attrs: { name: 'A' } },
      { kind: 'deleteEdge', id: ids.flow2 }
    ] }) }
  ]

  for (const { name, build } of cases) {
    it(`${name} restores the initial state exactly`, () => {
      const before = fixture()
      const applied = execute(before, build(before))
      expect(applied.doc).not.toEqual(before)
      expect(execute(applied.doc, applied.inverse).doc).toEqual(before)
    })
  }

  it('setAttrs removes keys with undefined and restores them', () => {
    const before = execute(fixture(), { kind: 'setAttrs', id: ids.task, attrs: { name: 'Check' } }).doc
    const applied = execute(before, { kind: 'setAttrs', id: ids.task, attrs: { name: undefined } })
    expect(applied.doc.nodes[ids.task]!.attrs).not.toHaveProperty('name')
    expect(execute(applied.doc, applied.inverse).doc).toEqual(before)
  })
})

describe('dependencies', () => {
  it('collects children and attached boundary events recursively', () => {
    const doc = fixture()
    expect(expandDependents(doc, [ids.sub]).sort()).toEqual([ids.boundary, ids.sub, ids.task].sort())
    expect(expandDependents(doc, [ids.task]).sort()).toEqual([ids.boundary, ids.task].sort())
    expect(expandDependents(doc, [ids.start])).toEqual([ids.start])
  })
})

describe('deleting', () => {
  it('takes children, boundary events and all touched edges along', () => {
    const doc = fixture()
    const result = execute(doc, deleteElements(doc, [ids.sub])).doc
    expect(Object.keys(result.nodes).sort()).toEqual([ids.end, ids.start].sort())
    expect(Object.keys(result.edges)).toEqual([])
  })

  it('can be undone completely', () => {
    const doc = fixture()
    const applied = execute(doc, deleteElements(doc, [ids.sub]))
    expect(execute(applied.doc, applied.inverse).doc).toEqual(doc)
  })

  it('removes the boundary event when deleting an activity', () => {
    const doc = fixture()
    const result = execute(doc, deleteElements(doc, [ids.task])).doc
    expect(result.nodes[ids.boundary]).toBeUndefined()
    expect(result.nodes[ids.sub]).toBeDefined()
  })

  it('refuses to delete a node that still has an edge', () => {
    const doc = fixture()
    expect(() => execute(doc, { kind: 'deleteNode', id: ids.start })).toThrow(ModelError)
  })
})

describe('moving', () => {
  it('takes content and boundary events along without moving them twice', () => {
    const doc = fixture()
    const result = execute(doc, moveNodes(doc, [ids.sub, ids.task], 10, 20)).doc
    expect(result.nodes[ids.task]!.x).toBe(doc.nodes[ids.task]!.x + 10)
    expect(result.nodes[ids.boundary]!.y).toBe(doc.nodes[ids.boundary]!.y + 20)
    expect(result.nodes[ids.start]!.x).toBe(doc.nodes[ids.start]!.x)
  })
})

describe('nesting', () => {
  it('prevents an element from moving into its own descendant', () => {
    const doc = fixture()
    expect(() => execute(doc, { kind: 'setParent', id: ids.sub, parent: ids.task })).toThrow(ModelError)
  })

  it('allows moving out to the top level', () => {
    const doc = fixture()
    expect(execute(doc, { kind: 'setParent', id: ids.task, parent: null }).doc.nodes[ids.task]!.parent).toBeNull()
  })
})

describe('history', () => {
  it('undoes several steps in reverse order', () => {
    const start = initialState(fixture())
    let state = commit(start, { kind: 'moveNodes', ids: [ids.task], dx: 10, dy: 0 }, 'moving')
    state = commit(state, { kind: 'setAttrs', id: ids.task, attrs: { name: 'Check' } }, 'Rename')
    state = commit(state, deleteElements(state.doc, [ids.end]), 'deleting')

    expect(undoLabel(state)).toBe('deleting')
    state = undo(state)
    expect(state.doc.nodes[ids.end]).toBeDefined()
    state = undo(state)
    expect(state.doc.nodes[ids.task]!.attrs).not.toHaveProperty('name')
    state = undo(state)
    expect(state.doc).toEqual(start.doc)
    expect(canUndo(state)).toBe(false)
  })

  it('restores the same state via redo', () => {
    let state = commit(initialState(fixture()), { kind: 'moveNodes', ids: [ids.task], dx: 42, dy: 7 }, 'moving')
    const after = state.doc
    state = redo(undo(state))
    expect(state.doc).toEqual(after)
    expect(canRedo(state)).toBe(false)
  })

  it('discards the redo path as soon as something new happens', () => {
    let state = commit(initialState(fixture()), { kind: 'moveNodes', ids: [ids.task], dx: 5, dy: 0 }, 'A')
    state = undo(state)
    expect(canRedo(state)).toBe(true)
    state = commit(state, { kind: 'moveNodes', ids: [ids.task], dx: 0, dy: 5 }, 'B')
    expect(canRedo(state)).toBe(false)
  })

  it('stays unchanged with an empty history', () => {
    const state = initialState(fixture())
    expect(undo(state)).toBe(state)
    expect(redo(state)).toBe(state)
  })
})

describe('coalescing steps', () => {
  it('turns continuous typing into a single undo step', () => {
    const start = initialState(fixture())
    let state = start
    for (const name of ['P', 'Pr', 'Che', 'Chec', 'Check', 'Check']) {
      state = commit(state, { kind: 'setAttrs', id: ids.task, attrs: { name } }, 'Label', `name:${ids.task}`)
    }
    expect(state.doc.nodes[ids.task]!.attrs['name']).toBe('Check')
    expect(state.past).toHaveLength(1)

    state = undo(state)
    expect(state.doc).toEqual(start.doc)
  })

  it('separates with a different key', () => {
    let state = commit(initialState(fixture()), { kind: 'setAttrs', id: ids.task, attrs: { name: 'A' } }, 'Label', `name:${ids.task}`)
    state = commit(state, { kind: 'setAttrs', id: ids.start, attrs: { name: 'B' } }, 'Label', `name:${ids.start}`)
    expect(state.past).toHaveLength(2)
  })

  it('separates when something else happens in between', () => {
    let state = commit(initialState(fixture()), { kind: 'setAttrs', id: ids.task, attrs: { name: 'A' } }, 'Label', `name:${ids.task}`)
    state = commit(state, { kind: 'moveNodes', ids: [ids.task], dx: 10, dy: 0 }, 'moving')
    state = commit(state, { kind: 'setAttrs', id: ids.task, attrs: { name: 'AB' } }, 'Label', `name:${ids.task}`)
    expect(state.past).toHaveLength(3)
  })
})
