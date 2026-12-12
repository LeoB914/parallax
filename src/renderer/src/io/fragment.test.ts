import { beforeEach, describe, expect, it } from 'vitest'
import { execute } from '../model/commands'
import { makeEdge, makeNode } from '../model/edits'
import { resetIds } from '../model/ids'
import { type ModelNode, emptyDocument } from '../model/types'
import { extractFragment, fragmentToText, insertFragment, parseFragment } from './fragment'

beforeEach(() => resetIds())

/** Subprocess with content, an attached boundary event and edges to the outside. */
function sample() {
  let doc = emptyDocument('bpmn')
  const add = (n: ModelNode) => {
    doc = execute(doc, { kind: 'createNode', node: n }).doc
    return n
  }
  const outer = add(makeNode({ type: 'bpmn:StartEvent', x: -100, y: 0, width: 36, height: 36 }))
  const sub = add(makeNode({ type: 'bpmn:SubProcess', x: 0, y: -40, width: 200, height: 140, attrs: { isExpanded: true } }))
  const task = add({ ...makeNode({ type: 'bpmn:Task', x: 40, y: 0, width: 100, height: 80 }), parent: sub.id })
  const boundary = add({
    ...makeNode({ type: 'bpmn:BoundaryEvent', x: 120, y: 62, width: 36, height: 36 }),
    parent: sub.id,
    attachedTo: task.id
  })
  const edge = makeEdge('bpmn:SequenceFlow', outer.id, sub.id)
  doc = execute(doc, { kind: 'createEdge', edge: edge }).doc
  return { doc, outer, sub, task, boundary, edge }
}

describe('cutting out a fragment', () => {
  it('takes children and attached boundary events along', () => {
    const { doc, sub, task, boundary } = sample()
    const f = extractFragment(doc, [sub.id])
    expect(f.nodes.map((n) => n.id).sort()).toEqual([sub.id, task.id, boundary.id].sort())
  })

  it('cuts references pointing out of the fragment', () => {
    const { doc, task } = sample()
    // Only the task (with its boundary event), without the subprocess.
    const f = extractFragment(doc, [task.id])
    const copy = f.nodes.find((n) => n.id === task.id)!
    expect(copy.parent).toBeNull()
    // The boundary event stays attached to the task -- it is included after all.
    const boundaryCopy = f.nodes.find((n) => n.type === 'bpmn:BoundaryEvent')!
    expect(boundaryCopy.attachedTo).toBe(task.id)
  })

  it('only takes edges whose both ends are included', () => {
    const { doc, sub } = sample()
    expect(extractFragment(doc, [sub.id]).edges).toHaveLength(0)
  })

  it('takes edges when both ends are in the fragment', () => {
    const { doc, outer, sub } = sample()
    expect(extractFragment(doc, [outer.id, sub.id]).edges).toHaveLength(1)
  })
})

describe('clipboard as text', () => {
  it('survives the round trip through text unchanged', () => {
    const { doc, sub } = sample()
    const f = extractFragment(doc, [sub.id])
    expect(parseFragment(fragmentToText(f))).toEqual(f)
  })

  it('recognises foreign text instead of failing', () => {
    expect(parseFragment('hello world')).toBeNull()
    expect(parseFragment('{"format":"something else"}')).toBeNull()
  })
})

describe('Paste', () => {
  it('assigns new ids and offsets the fragment', () => {
    const { doc, sub } = sample()
    const f = extractFragment(doc, [sub.id])
    const { command, ids } = insertFragment(f, { x: 30, y: 30 })
    const fresh = execute(doc, command).doc

    // Original and copy exist side by side.
    expect(Object.keys(fresh.nodes)).toHaveLength(Object.keys(doc.nodes).length + f.nodes.length)
    for (const id of ids) expect(doc.nodes[id] ?? doc.edges[id]).toBeUndefined()

    const copiedSub = fresh.nodes[ids[0]!]!
    expect(copiedSub.x).toBe(sub.x + 30)
  })

  it('keeps nesting and attachment within the fragment', () => {
    const { doc, sub } = sample()
    const f = extractFragment(doc, [sub.id])
    const { command, ids } = insertFragment(f, { x: 0, y: 0 })
    const fresh = execute(doc, command).doc

    const copies = ids.map((id) => fresh.nodes[id]).filter(Boolean) as ModelNode[]
    const copiedSub = copies.find((n) => n.type === 'bpmn:SubProcess')!
    const copiedTask = copies.find((n) => n.type === 'bpmn:Task')!
    const copiedBoundary = copies.find((n) => n.type === 'bpmn:BoundaryEvent')!

    expect(copiedTask.parent).toBe(copiedSub.id)
    expect(copiedBoundary.attachedTo).toBe(copiedTask.id)
    // And no longer points to the original.
    expect(copiedBoundary.attachedTo).not.toBe(doc.nodes[copiedBoundary.attachedTo!]?.id === copiedTask.id ? undefined : 'n_3')
  })

  it('puts the fragment into a given container', () => {
    const { doc, outer, sub } = sample()
    const f = extractFragment(doc, [outer.id])
    const { command, ids } = insertFragment(f, { x: 0, y: 0 }, sub.id)
    const fresh = execute(doc, command).doc
    expect(fresh.nodes[ids[0]!]!.parent).toBe(sub.id)
  })

  it('can be undone completely', () => {
    const { doc, sub } = sample()
    const f = extractFragment(doc, [sub.id])
    const applied = execute(doc, insertFragment(f, { x: 20, y: 20 }).command)
    expect(execute(applied.doc, applied.inverse).doc).toEqual(doc)
  })
})
