import { describe, expect, it } from 'vitest'
import { execute } from '../model/commands'
import { makeEdge, makeNode } from '../model/edits'
import { emptyDocument } from '../model/types'
import { FILE_VERSION, FileFormatError, parse, safeFileName, serialize } from './modelfile'

function sample() {
  let doc = emptyDocument('bpmn')
  const a = makeNode({ type: 'bpmn:StartEvent', x: 0, y: 0, width: 36, height: 36 })
  const b = makeNode({ type: 'bpmn:Task', x: 120, y: -22, width: 100, height: 80, attrs: { name: 'Check' } })
  doc = execute(doc, { kind: 'createNode', node: a }).doc
  doc = execute(doc, { kind: 'createNode', node: b }).doc
  doc = execute(doc, { kind: 'createEdge', edge: makeEdge('bpmn:SequenceFlow', a.id, b.id) }).doc
  return doc
}

describe('file format', () => {
  it('survives saving and loading unchanged', () => {
    const doc = sample()
    const loaded = parse(serialize('Order process', doc))
    expect(loaded.document).toEqual(doc)
    expect(loaded.title).toBe('Order process')
  })

  it('writes readable JSON with a version', () => {
    const text = serialize('X', sample())
    expect(JSON.parse(text).version).toBe(FILE_VERSION)
    expect(text).toContain('\n  ')
  })

  it('opens files from before the rename', () => {
    const alt = serialize('Alt', sample()).replace('"format": "parallax"', '"format": "modelling-suite"')
    expect(parse(alt).title).toBe('Alt')
  })

  it('rejects foreign files', () => {
    expect(() => parse('{"format":"anderes-tool"}')).toThrow(FileFormatError)
  })

  it('rejects broken JSON with a clear message', () => {
    expect(() => parse('{nicht json')).toThrow(/valid JSON/)
  })

  it('rejects newer format versions instead of guessing', () => {
    const text = serialize('X', sample()).replace('"version": 1', '"version": 99')
    expect(() => parse(text)).toThrow(/newer version/)
  })

  it('detects edges pointing into nothing', () => {
    const doc = sample()
    const broken = JSON.parse(serialize('X', doc))
    broken.document.nodes = {}
    broken.document.nodeOrder = []
    expect(() => parse(JSON.stringify(broken))).toThrow(/missing element/)
  })

  it('rejects unknown languages', () => {
    const text = serialize('X', sample()).replace('"language": "bpmn"', '"language": "klingon"')
    expect(() => parse(text)).toThrow(/Unknown modelling language/)
  })

  it('falls back to a default name for an empty title', () => {
    const text = serialize('   ', sample())
    expect(parse(text).title).toBe('Model')
  })
})

describe('safeFileName', () => {
  it('removes characters file systems do not like', () => {
    expect(safeFileName('A/B:C*D', 'parallax')).toBe('A-B-C-D.parallax')
  })

  it('falls back to a default name for an empty title', () => {
    expect(safeFileName('   ', 'svg')).toBe('Model.svg')
  })
})

describe('model properties', () => {
  it('survive the round trip', () => {
    const doc = { ...emptyDocument('uml'), attrs: { diagram: 'sequence' } }
    const { document } = parse(serialize('Flow', doc))
    expect(document.attrs['diagram']).toBe('sequence')
  })

  it('if missing in an older file they are empty afterwards instead of undefined', () => {
    const raw = JSON.parse(serialize('Alt', emptyDocument('erm')))
    delete raw.document.attrs
    const { document } = parse(JSON.stringify(raw))
    expect(document.attrs).toEqual({})
  })
})
