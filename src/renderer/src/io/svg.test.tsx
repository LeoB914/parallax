import { describe, expect, it } from 'vitest'
import { bpmnPack } from '../language/bpmn/index'
import { execute } from '../model/commands'
import { makeEdge, makeNode } from '../model/edits'
import { type ModelDocument, emptyDocument } from '../model/types'
import { documentToSvg } from './svg'

function sample(): ModelDocument {
  let doc = emptyDocument('bpmn')
  const start = makeNode({ type: 'bpmn:StartEvent', x: 0, y: 0, width: 36, height: 36, attrs: { eventDefinition: 'message' } })
  const task = makeNode({ type: 'bpmn:UserTask', x: 140, y: -22, width: 100, height: 80, attrs: { name: 'Check' } })
  const end = makeNode({ type: 'bpmn:EndEvent', x: 320, y: 0, width: 36, height: 36, attrs: { eventDefinition: 'terminate' } })
  for (const node of [start, task, end]) doc = execute(doc, { kind: 'createNode', node }).doc
  for (const edge of [
    makeEdge('bpmn:SequenceFlow', start.id, task.id),
    makeEdge('bpmn:SequenceFlow', task.id, end.id)
  ]) {
    doc = execute(doc, { kind: 'createEdge', edge }).doc
  }
  return doc
}

describe('SVG-Export', () => {
  it('produces a standalone SVG with view box and dimensions', () => {
    const { svg, width, height } = documentToSvg(sample(), bpmnPack)
    expect(svg).toContain('<?xml version="1.0"')
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain('viewBox=')
    expect(width).toBeGreaterThan(356)
    expect(height).toBeGreaterThan(80)
  })

  // Without this resolution the file would be colourless outside the app: the
  // app's CSS variables do not exist there.
  it('resolves all colour variables to real values', () => {
    const { svg } = documentToSvg(sample(), bpmnPack)
    expect(svg).not.toMatch(/var\(--/)
    expect(svg).toContain('rgba(0,0,0,0.84)')
  })

  it('knows the dark mode too', () => {
    const { svg } = documentToSvg(sample(), bpmnPack, 'dark')
    expect(svg).toContain('#1c1c1e')
    expect(svg).not.toMatch(/var\(--/)
  })

  it('includes labels, symbols and arrowheads', () => {
    const { svg } = documentToSvg(sample(), bpmnPack)
    expect(svg).toContain('Check')
    expect(svg).toContain('<marker')
    expect(svg).toContain('marker-end')
  })

  it('leaves a margin left and top instead of sticking to the edge', () => {
    const { svg } = documentToSvg(sample(), bpmnPack)
    const viewBox = /viewBox="(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/.exec(svg)!
    expect(Number(viewBox[1])).toBeLessThan(0)
    expect(Number(viewBox[2])).toBeLessThan(0)
  })

  it('copes with an empty model', () => {
    const { width, height } = documentToSvg(emptyDocument('bpmn'), bpmnPack)
    expect(width).toBeGreaterThan(0)
    expect(height).toBeGreaterThan(0)
  })
})
