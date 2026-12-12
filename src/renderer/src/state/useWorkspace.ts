import { useCallback, useMemo, useState } from 'react'
import { DEFAULT_VIEWPORT, type Viewport } from '../canvas/viewport'
import type { Command } from '../model/commands'
import {
  type EditorState,
  canRedo as canRedoOf,
  canUndo as canUndoOf,
  commit,
  initialState,
  redo as redoOf,
  redoLabel as redoLabelOf,
  undo as undoOf,
  undoLabel as undoLabelOf
} from '../model/history'
import type { SimulationState } from '../language/types'
import { type Attrs, type ElementId, type ModelDocument, emptyDocument } from '../model/types'
import { type LanguageId, getLanguage } from './languages'

/**
 * An open model with everything that belongs to it.
 *
 * Deliberately one single state instead of separate stores for tabs,
 * documents, selection and viewport: otherwise four things would have to be
 * cleaned up in sync when a tab is closed, and that is exactly where leaks
 * arise.
 */
export interface TabState {
  id: string
  title: string
  language: LanguageId
  editor: EditorState
  selection: readonly ElementId[]
  viewport: Viewport
  /** The viewport is centred once when the canvas is first built. */
  viewportCentred: boolean
  /** Path of the matching file, if it was saved before. */
  path: string | null
  /**
   * The document as of the last save. Since documents are immutable,
   * comparing object identity is enough to detect changes.
   */
  savedDoc: ModelDocument | null
  /**
   * State of a running simulation, or null. Deliberately next to the document
   * and not inside it: playing through is not a change to the model and
   * therefore belongs neither in the history nor in the file.
   */
  simulation: SimulationState | null
}

/**
 * Are there unsaved changes?
 *
 * A freshly opened, untouched model explicitly does not count. Otherwise
 * the app would ask on quit even when only an empty tab is open -- and
 * people quickly get used to clicking such questions away.
 */
export function isDirty(tab: TabState): boolean {
  if (tab.editor.doc === tab.savedDoc) return false
  // savedDoc without a path: an adopted model (transformation, recovery) that
  // was changed since it was adopted or never was on disk.
  return tab.editor.past.length > 0 || tab.path !== null || tab.savedDoc !== null
}

let nextTabId = 1

export function useWorkspace() {
  const [tabs, setTabs] = useState<TabState[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)

  const activeTab = useMemo(() => tabs.find((t) => t.id === activeId) ?? null, [tabs, activeId])

  /** Changes exactly the active tab. All edits go through here. */
  const patchActive = useCallback(
    (fn: (tab: TabState) => TabState) => {
      setTabs((prev) => prev.map((t) => (t.id === activeId ? fn(t) : t)))
    },
    [activeId]
  )

  /**
   * Creates a new model. `attrs` and `titleHint` allow starting right away in
   * a specific variant -- e.g. a sequence instead of a class diagram.
   */
  const open = useCallback((language: LanguageId, attrs: Attrs = {}, titleHint?: string): string | null => {
    const meta = getLanguage(language)
    if (meta.status !== 'building') return null
    // The id is created outside the updater: a side effect inside it would
    // produce two different ids on double evaluation -- and the active tab
    // might not be the new one.
    const id = `t${nextTabId++}`
    setTabs((prev) => [
      ...prev,
      {
        id,
        title: `${titleHint ?? meta.defaultTitle} ${prev.filter((t) => t.language === language).length + 1}`,
        language,
        editor: initialState({ ...emptyDocument(language), attrs }),
        selection: [],
        viewport: DEFAULT_VIEWPORT,
        viewportCentred: false,
        path: null,
        savedDoc: null,
        simulation: null
      }
    ])
    setActiveId(id)
    return id
  }, [])

  /**
   * Opens an existing model in a new tab. `recovered`: restored after a crash
   * -- then it counts as unsaved.
   */
  const adopt = useCallback((title: string, document: ModelDocument, path: string | null, recovered = false) => {
    const id = `t${nextTabId++}`
    setTabs((prev) => [
      ...prev,
      {
        id,
        title,
        language: document.language,
        editor: initialState(document),
        selection: [],
        viewport: DEFAULT_VIEWPORT,
        viewportCentred: false,
        path,
        // Freshly loaded means: nothing changed yet. Recovered means: a different
        // state was saved.
        savedDoc: recovered ? emptyDocument(document.language) : document,
        simulation: null
      }
    ])
    setActiveId(id)
  }, [])

  /**
   * Records that a tab's state is on disk.
   * Deliberately by id instead of "the active one": when closing, a tab is
   * saved that does not have to be in the foreground.
   */
  const markSaved = useCallback((id: string, path: string) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, path, savedDoc: t.editor.doc } : t)))
  }, [])

  const close = useCallback((id: string) => {
    setTabs((prev) => {
      const index = prev.findIndex((t) => t.id === id)
      if (index === -1) return prev
      const next = prev.filter((t) => t.id !== id)
      // Like in the browser: the right neighbour moves up, otherwise the left one.
      setActiveId((current) => (current === id ? (next[index]?.id ?? next[index - 1]?.id ?? null) : current))
      return next
    })
  }, [])

  const activate = useCallback((id: string) => setActiveId(id), [])

  /** Back to the start screen without closing open models. */
  const goHome = useCallback(() => setActiveId(null), [])

  /** Sets the simulation state; null ends the simulation. */
  const setSimulation = useCallback(
    (state: SimulationState | null) => patchActive((tab) => ({ ...tab, simulation: state })),
    [patchActive]
  )

  const rename = useCallback((id: string, title: string) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, title } : t)))
  }, [])

  /** New file location without saving, e.g. after the file was renamed. */
  const setPath = useCallback((id: string, path: string) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, path } : t)))
  }, [])

  const cycle = useCallback(
    (delta: number) => {
      setActiveId((current) => {
        if (tabs.length === 0) return current
        const index = tabs.findIndex((t) => t.id === current)
        const next = ((((index === -1 ? 0 : index) + delta) % tabs.length) + tabs.length) % tabs.length
        return tabs[next]!.id
      })
    },
    [tabs]
  )

  // --- Editing --------------------------------------------------------------

  /**
   * Runs a command and records it in the history under `label`.
   * The same `coalesceKey` in a row = one shared step (e.g. typing).
   */
  const run = useCallback(
    (command: Command, label: string, coalesceKey?: string) => {
      patchActive((tab) => ({
        ...tab,
        editor: commit(tab.editor, command, label, coalesceKey),
        // A change to the net invalidates the running simulation.
        simulation: null
      }))
    },
    [patchActive]
  )

  /**
   * Like `run`, but for a specific tab -- an AI program does not necessarily
   * edit the model that is in front. If the command fails because the model
   * has changed in the meantime, the tab stays untouched instead of dragging
   * the UI down with it.
   */
  const runOn = useCallback((id: string, command: Command, label: string) => {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== id) return tab
        try {
          return { ...tab, editor: commit(tab.editor, command, label), simulation: null }
        } catch (error) {
          console.error('Change discarded:', error)
          return tab
        }
      })
    )
  }, [])

  const undo = useCallback(() => {
    patchActive((tab) => {
      const editor = undoOf(tab.editor)
      // What no longer exists cannot stay selected either.
      return { ...tab, editor, selection: pruneSelection(tab.selection, editor) }
    })
  }, [patchActive])

  const redo = useCallback(() => {
    patchActive((tab) => {
      const editor = redoOf(tab.editor)
      return { ...tab, editor, selection: pruneSelection(tab.selection, editor) }
    })
  }, [patchActive])

  const setSelection = useCallback(
    (selection: readonly ElementId[]) => patchActive((tab) => ({ ...tab, selection })),
    [patchActive]
  )

  const setViewport = useCallback(
    (updater: (vp: Viewport) => Viewport) =>
      patchActive((tab) => ({ ...tab, viewport: updater(tab.viewport) })),
    [patchActive]
  )

  const centreViewportOnce = useCallback(
    (size: { width: number; height: number }) =>
      patchActive((tab) =>
        tab.viewportCentred
          ? tab
          : { ...tab, viewportCentred: true, viewport: { x: size.width / 2, y: size.height / 2, scale: 1 } }
      ),
    [patchActive]
  )

  return {
    tabs,
    activeTab,
    open,
    adopt,
    markSaved,
    close,
    activate,
    goHome,
    rename,
    setPath,
    cycle,
    run,
    runOn,
    undo,
    redo,
    setSelection,
    setSimulation,
    setViewport,
    centreViewportOnce,
    canUndo: activeTab ? canUndoOf(activeTab.editor) : false,
    canRedo: activeTab ? canRedoOf(activeTab.editor) : false,
    undoLabel: activeTab ? undoLabelOf(activeTab.editor) : null,
    redoLabel: activeTab ? redoLabelOf(activeTab.editor) : null
  }
}

function pruneSelection(selection: readonly ElementId[], editor: EditorState): readonly ElementId[] {
  const next = selection.filter((id) => editor.doc.nodes[id] || editor.doc.edges[id])
  return next.length === selection.length ? selection : next
}
