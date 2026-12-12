import { describe, expect, it } from 'vitest'
import { DEFAULT_VIEWPORT } from '../canvas/viewport'
import { commit, initialState, undo } from '../model/history'
import { makeNode } from '../model/edits'
import { type ModelDocument, emptyDocument } from '../model/types'
import { type TabState, isDirty } from './useWorkspace'

const tab = (doc: ModelDocument, partial: Partial<TabState> = {}): TabState => ({
  id: 't',
  title: 'Model',
  language: 'petri',
  editor: initialState(doc),
  selection: [],
  viewport: DEFAULT_VIEWPORT,
  viewportCentred: false,
  path: null,
  savedDoc: null,
  simulation: null,
  ...partial
})

const withNodes = (t: TabState): TabState => ({
  ...t,
  editor: commit(
    t.editor,
    { kind: 'createNode', node: makeNode({ type: 'petri:Place', x: 0, y: 0, width: 46, height: 46 }) },
    'Place'
  )
})

describe('isDirty', () => {
  it('a new, untouched tab counts as saved', () => {
    expect(isDirty(tab(emptyDocument('petri')))).toBe(false)
  })

  it('a new tab with a change counts as unsaved', () => {
    expect(isDirty(withNodes(tab(emptyDocument('petri'))))).toBe(true)
  })

  it('a freshly adopted model (conversion, import) counts as saved', () => {
    const doc = emptyDocument('petri')
    expect(isDirty(tab(doc, { savedDoc: doc }))).toBe(false)
  })

  it('an adopted model stays unsaved after changing and undoing', () => {
    const doc = emptyDocument('petri')
    const changed = withNodes(tab(doc, { savedDoc: doc }))
    expect(isDirty({ ...changed, editor: undo(changed.editor) })).toBe(true)
  })

  it('a restored model counts as unsaved until it is saved', () => {
    const doc = emptyDocument('petri')
    const restored = tab(doc, { savedDoc: emptyDocument('petri') })
    expect(isDirty(restored)).toBe(true)
    expect(isDirty({ ...restored, savedDoc: doc, path: '/x.parallax' })).toBe(false)
  })
})
