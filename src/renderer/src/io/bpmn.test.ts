import { beforeEach, describe, expect, it } from 'vitest'
import { execute } from '../model/commands'
import { makeEdge, makeNode } from '../model/edits'
import { resetIds } from '../model/ids'
import { type ModelDocument, type ModelNode, emptyDocument } from '../model/types'
import { bpmnXmlToDocument, documentToBpmnXml } from './bpmn'

beforeEach(() => resetIds())

/**
 * A collaboration with everything that typically gets lost in exchange:
 * two pools, nesting, an attached boundary event, event types, markers and
 * a message flow across the pool boundary.
 */
function collaboration(): ModelDocument {
  let doc = emptyDocument('bpmn')
  const add = (node: ModelNode) => {
    doc = execute(doc, { kind: 'createNode', node }).doc
    return node
  }

  const customer = add(makeNode({ type: 'bpmn:Participant', x: 0, y: 0, width: 600, height: 200, attrs: { name: 'Customer' } }))
  const supplier = add(makeNode({ type: 'bpmn:Participant', x: 0, y: 240, width: 600, height: 200, attrs: { name: 'Supplier' } }))

  const start = add(makeNode({ type: 'bpmn:StartEvent', x: 60, y: 80, width: 36, height: 36, parent: customer.id, attrs: { eventDefinition: 'none' } }))
  const placeOrder = add(makeNode({ type: 'bpmn:UserTask', x: 160, y: 60, width: 100, height: 80, parent: customer.id, attrs: { name: 'Order', loop: 'parallel' } }))

  const receive = add(makeNode({ type: 'bpmn:StartEvent', x: 60, y: 320, width: 36, height: 36, parent: supplier.id, attrs: { eventDefinition: 'message' } }))
  const checkTask = add(makeNode({ type: 'bpmn:ServiceTask', x: 160, y: 300, width: 100, height: 80, parent: supplier.id, attrs: { name: 'Check' } }))
  const deadline = add(makeNode({
    type: 'bpmn:BoundaryEvent',
    x: 220, y: 362, width: 36, height: 36,
    parent: supplier.id, attachedTo: checkTask.id,
    attrs: { eventDefinition: 'timer', isInterrupting: false }
  }))
  const end = add(makeNode({ type: 'bpmn:EndEvent', x: 340, y: 320, width: 36, height: 36, parent: supplier.id, attrs: { eventDefinition: 'terminate' } }))

  for (const edge of [
    makeEdge('bpmn:SequenceFlow', start.id, placeOrder.id),
    makeEdge('bpmn:SequenceFlow', receive.id, checkTask.id),
    makeEdge('bpmn:SequenceFlow', checkTask.id, end.id),
    makeEdge('bpmn:MessageFlow', placeOrder.id, receive.id)
  ]) {
    doc = execute(doc, { kind: 'createEdge', edge }).doc
  }
  // Only so the variable is used -- the boundary event is already attached.
  expect(deadline.attachedTo).toBe(checkTask.id)
  return doc
}

describe('Export nach BPMN 2.0', () => {
  it('produces valid XML with collaboration, processes and diagram data', async () => {
    const { xml } = await documentToBpmnXml(collaboration(), 'Order process')
    expect(xml).toContain('<bpmn:definitions')
    expect(xml).toContain('<bpmn:collaboration')
    expect(xml).toContain('<bpmn:participant')
    expect(xml).toContain('<bpmn:process')
    // Without diagram data the file would be just a data model for other tools.
    expect(xml).toContain('<bpmndi:BPMNDiagram')
    expect(xml).toContain('<bpmndi:BPMNShape')
    expect(xml).toContain('<bpmndi:BPMNEdge')
    expect(xml).toContain('<dc:Bounds')
  })

  it('writes event definitions and markers', async () => {
    const { xml } = await documentToBpmnXml(collaboration(), 'X')
    expect(xml).toContain('bpmn:messageEventDefinition')
    expect(xml).toContain('bpmn:timerEventDefinition')
    expect(xml).toContain('bpmn:terminateEventDefinition')
    expect(xml).toContain('bpmn:multiInstanceLoopCharacteristics')
    expect(xml).toContain('cancelActivity="false"')
  })

  it('puts the message flow into the collaboration, not into a process', async () => {
    const { xml } = await documentToBpmnXml(collaboration(), 'X')
    const collab = xml.slice(xml.indexOf('<bpmn:collaboration'), xml.indexOf('</bpmn:collaboration>'))
    expect(collab).toContain('<bpmn:messageFlow')
  })

  it('reports what cannot be translated without loss', async () => {
    let doc = emptyDocument('bpmn')
    doc = execute(doc, {
      kind: 'createNode',
      node: makeNode({ type: 'bpmn:StartEvent', x: 0, y: 0, width: 36, height: 36, attrs: { name: 'Multiple', eventDefinition: 'multiple' } })
    }).doc
    const { warnings } = await documentToBpmnXml(doc, 'X')
    expect(warnings.join(' ')).toMatch(/multiple events/)
  })
})

describe('round trip', () => {
  it('keeps structure, types, attachment and connections', async () => {
    const original = collaboration()
    const { xml } = await documentToBpmnXml(original, 'Order process')
    const reloaded = await bpmnXmlToDocument(xml)
    const doc = reloaded.document

    expect(reloaded.title).toBe('Order process')

    const types = Object.values(doc.nodes).map((n) => n.type).sort()
    expect(types).toEqual(Object.values(original.nodes).map((n) => n.type).sort())

    // Both pools with their names
    const pools = Object.values(doc.nodes).filter((n) => n.type === 'bpmn:Participant')
    expect(pools.map((p) => p.attrs['name']).sort()).toEqual(['Customer', 'Supplier'])

    // Elements are back in their pool
    const checkTask = Object.values(doc.nodes).find((n) => n.attrs['name'] === 'Check')!
    expect(pools.some((p) => p.id === checkTask.parent)).toBe(true)

    // The boundary event is attached to the same activity again
    const boundary = Object.values(doc.nodes).find((n) => n.type === 'bpmn:BoundaryEvent')!
    expect(boundary.attachedTo).toBe(checkTask.id)
    expect(boundary.attrs['isInterrupting']).toBe(false)
    expect(boundary.attrs['eventDefinition']).toBe('timer')

    // Event types and markers
    const receive = Object.values(doc.nodes).find(
      (n) => n.type === 'bpmn:StartEvent' && n.attrs['eventDefinition'] === 'message'
    )
    expect(receive).toBeDefined()
    const placeOrder = Object.values(doc.nodes).find((n) => n.attrs['name'] === 'Order')!
    expect(placeOrder.attrs['loop']).toBe('parallel')

    // All four connections, with the right types
    const variants = Object.values(doc.edges).map((e) => e.type).sort()
    expect(variants).toEqual(['bpmn:MessageFlow', 'bpmn:SequenceFlow', 'bpmn:SequenceFlow', 'bpmn:SequenceFlow'])
  })

  it('takes position and size from the diagram data', async () => {
    const original = collaboration()
    const { xml } = await documentToBpmnXml(original, 'X')
    const doc = (await bpmnXmlToDocument(xml)).document
    const checkTask = Object.values(doc.nodes).find((n) => n.attrs['name'] === 'Check')!
    expect({ x: checkTask.x, y: checkTask.y, w: checkTask.width, h: checkTask.height }).toEqual({
      x: 160, y: 300, w: 100, h: 80
    })
  })

  it('rejects files without BPMN definitions', async () => {
    await expect(bpmnXmlToDocument('<foo/>')).rejects.toThrow()
  })
})
