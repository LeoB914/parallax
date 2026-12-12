import { describe, expect, it } from 'vitest'
import { execute } from '../model/commands'
import { makeNode } from '../model/edits'
import { type ModelDocument, type ModelNode, emptyDocument } from '../model/types'
import { attachHostAt, containerAt, selectionRoots, snapToBorder } from './containment'

const isContainer = (n: ModelNode) => n.type === 'pool' || n.type === 'lane'
const rectOf = (doc: ModelDocument) => (id: string) => {
  const n = doc.nodes[id]!
  return { x: n.x, y: n.y, width: n.width, height: n.height }
}

function build(nodes: ModelNode[]): ModelDocument {
  let doc = emptyDocument('bpmn')
  for (const node of nodes) doc = execute(doc, { kind: 'createNode', node }).doc
  return doc
}

describe('containerAt', () => {
  it('picks the innermost container when nested', () => {
    const pool = { ...makeNode({ type: 'pool', x: 0, y: 0, width: 600, height: 200 }) }
    const lane = { ...makeNode({ type: 'lane', x: 30, y: 0, width: 570, height: 100 }), parent: pool.id }
    const doc = build([pool, lane])
    expect(containerAt(doc, { x: 300, y: 50 }, { isContainer, rectOf: rectOf(doc) })).toBe(lane.id)
    expect(containerAt(doc, { x: 300, y: 150 }, { isContainer, rectOf: rectOf(doc) })).toBe(pool.id)
  })

  it('returns nothing outside all containers', () => {
    const pool = makeNode({ type: 'pool', x: 0, y: 0, width: 100, height: 100 })
    const doc = build([pool])
    expect(containerAt(doc, { x: 500, y: 500 }, { isContainer, rectOf: rectOf(doc) })).toBeNull()
  })

  it('skips excluded nodes — a pool is not its own container', () => {
    const pool = makeNode({ type: 'pool', x: 0, y: 0, width: 600, height: 200 })
    const doc = build([pool])
    const hit = containerAt(doc, { x: 300, y: 100 }, {
      isContainer,
      rectOf: rectOf(doc),
      exclude: new Set([pool.id])
    })
    expect(hit).toBeNull()
  })
})

describe('attachHostAt', () => {
  const canAttach = (host: ModelNode, childType: string) => childType === 'boundary' && host.type === 'task'

  it('finds the activity under the point', () => {
    const task = makeNode({ type: 'task', x: 0, y: 0, width: 100, height: 80 })
    const doc = build([task])
    expect(attachHostAt(doc, { x: 50, y: 40 }, 'boundary', { canAttach, rectOf: rectOf(doc) })).toBe(task.id)
  })

  it('attaches nothing to an invalid host', () => {
    const pool = makeNode({ type: 'pool', x: 0, y: 0, width: 100, height: 80 })
    const doc = build([pool])
    expect(attachHostAt(doc, { x: 50, y: 40 }, 'boundary', { canAttach, rectOf: rectOf(doc) })).toBeNull()
  })
})

describe('snapToBorder', () => {
  const host = { x: 100, y: 100, width: 200, height: 100 }
  const size = { width: 36, height: 36 }

  it('centres the element on the nearest edge', () => {
    // Near the bottom edge
    const bottom = snapToBorder(host, size, { x: 200, y: 195 })
    expect(bottom.y + size.height / 2).toBe(host.y + host.height)

    // Near the left edge
    const left = snapToBorder(host, size, { x: 105, y: 150 })
    expect(left.x + size.width / 2).toBe(host.x)
  })

  it('does not let the element slide past the edge', () => {
    const p = snapToBorder(host, size, { x: 999, y: 105 })
    const mid = p.x + size.width / 2
    expect(mid).toBeGreaterThanOrEqual(host.x)
    expect(mid).toBeLessThanOrEqual(host.x + host.width)
  })
})

describe('selectionRoots', () => {
  it('leaves out children whose parents are also selected', () => {
    const pool = makeNode({ type: 'pool', x: 0, y: 0, width: 600, height: 200 })
    const task = { ...makeNode({ type: 'task', x: 50, y: 50, width: 100, height: 80 }), parent: pool.id }
    const free = makeNode({ type: 'task', x: 800, y: 0, width: 100, height: 80 })
    const doc = build([pool, task, free])
    expect(selectionRoots(doc, [pool.id, task.id, free.id]).sort()).toEqual([pool.id, free.id].sort())
  })
})
