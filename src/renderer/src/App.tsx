import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from './canvas/Canvas'
import { type Viewport, zoomAt, zoomTo } from './canvas/viewport'
import { parse, serialize } from './io/modelfile'
import { useFileCommands } from './io/useFileCommands'
import { useMcp } from './ai/useMcp'
import { withCustomElements } from './language/custom'
import { packFor } from './language/registry'
import { epcToPetri } from './language/transform/epc-to-petri'
import { moveNodes } from './model/edits'
import { boundsOf } from './model/geometry'
import type { Attrs, ElementId, Point } from './model/types'
import type { Tool } from './state/tool'
import { useEditCommands } from './state/useEditCommands'
import { AiPanel } from './shell/AiPanel'
import { Inspector } from './shell/Inspector'
import { Palette } from './shell/Palette'
import { SimulationBar } from './shell/SimulationBar'
import { Resizer } from './shell/Resizer'
import { SettingsSheet } from './shell/SettingsSheet'
import { StatusBar } from './shell/StatusBar'
import { TitleBar } from './shell/TitleBar'
import { Welcome } from './shell/Welcome'
import { LANGUAGES, type LanguageId } from './state/languages'
import { PANEL_LIMITS, useSettings } from './state/settings'
import { isDirty, useWorkspace } from './state/useWorkspace'

/** Zoom step per key or button press. */
const ZOOM_STEP = 1.25

export default function App() {
  const ws = useWorkspace()
  const { settings, update: updateSettings, loaded: settingsLoaded } = useSettings()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  /**
   * Width while dragging. Only on release does it go into the settings --
   * saving every intermediate width would be wasteful.
   */
  const [panelPreview, setPanelPreview] = useState<{ palette?: number; inspector?: number }>({})
  /** Tool chosen from the palette; null = selection tool. */
  const [tool, setTool] = useState<Tool | null>(null)
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 })

  const { activeTab } = ws
  const platform = window.desktop?.platform ?? 'darwin'
  const language = activeTab?.language ?? null
  // User-defined elements are mixed into the language pack.
  const pack = useMemo(
    () => (language ? withCustomElements(packFor(language), settings.customElements) : null),
    [language, settings.customElements]
  )

  // --- View -----------------------------------------------------------------
  const handleSizeChange = useCallback(
    (size: { width: number; height: number }) => {
      setCanvasSize(size)
      // On first build, centre the model origin -- starting in the corner feels
      // as if one had already scrolled somewhere.
      ws.centreViewportOnce(size)
    },
    [ws]
  )

  const zoomByStep = useCallback(
    (factor: number) => {
      ws.setViewport((vp: Viewport) => zoomAt(vp, factor, canvasSize.width / 2, canvasSize.height / 2))
    },
    [canvasSize, ws]
  )

  /**
   * Fit everything. Was missing before -- with a model that had grown beyond
   * the edge, getting the overview back was tedious.
   */
  const zoomToFit = useCallback(() => {
    const doc = activeTab?.editor.doc
    if (!doc || canvasSize.width === 0) return
    const rects = doc.nodeOrder
      .map((id) => doc.nodes[id])
      .filter((n): n is NonNullable<typeof n> => !!n)
      .map((n) => ({ x: n.x, y: n.y, width: n.width, height: n.height }))
    const bounds = boundsOf(rects)
    if (!bounds) {
      resetZoomInternal()
      return
    }
    const margin = 48
    const scale = Math.min(
      3,
      Math.max(
        0.1,
        Math.min(
          (canvasSize.width - margin * 2) / Math.max(1, bounds.width),
          (canvasSize.height - margin * 2) / Math.max(1, bounds.height)
        )
      )
    )
    ws.setViewport(() => ({
      scale,
      x: canvasSize.width / 2 - (bounds.x + bounds.width / 2) * scale,
      y: canvasSize.height / 2 - (bounds.y + bounds.height / 2) * scale
    }))
  }, [activeTab, canvasSize, ws])

  const resetZoomInternal = useCallback(() => {
    ws.setViewport((vp: Viewport) => zoomTo(vp, 1, canvasSize.width / 2, canvasSize.height / 2))
  }, [canvasSize, ws])

  const resetZoom = useCallback(() => {
    ws.setViewport((vp: Viewport) => zoomTo(vp, 1, canvasSize.width / 2, canvasSize.height / 2))
  }, [canvasSize, ws])

  const toggleGrid = useCallback(
    () => updateSettings({ grid: { ...settings.grid, visible: !settings.grid.visible } }),
    [settings.grid, updateSettings]
  )

  // --- Editing --------------------------------------------------------------
  const work = useEditCommands({
    activeTab,
    run: ws.run,
    setSelection: ws.setSelection
  })
  const { deleteSelection, selectAll } = work

  /**
   * Move the selection with the arrow keys. The mouse is too coarse for
   * precise alignment -- and without this the only option is to turn off the
   * grid and jiggle.
   */
  const nudge = useCallback(
    (dx: number, dy: number) => {
      if (!activeTab || activeTab.selection.length === 0) return
      const doc = activeTab.editor.doc
      const ids = activeTab.selection.filter((id) => doc.nodes[id])
      if (ids.length === 0) return
      // Shared key: repeated presses stay one history step.
      ws.run(moveNodes(doc, ids, dx, dy), 'Move', `nudge:${ids.join(',')}`)
    },
    [activeTab, ws]
  )

  /** Request to the canvas to edit a label. */
  const [editRequest, setEditRequest] = useState<{ id: ElementId; nonce: number } | null>(null)
  const renameSelection = useCallback(() => {
    const id = activeTab?.selection.length === 1 ? activeTab.selection[0]! : null
    if (id) setEditRequest({ id, nonce: Date.now() })
  }, [activeTab])

  /** Resize from the properties panel, e.g. for UML classes. */
  const resizeElement = useCallback(
    (id: ElementId, width: number, height: number) => {
      const node = activeTab?.editor.doc.nodes[id]
      if (!node) return
      ws.run({ kind: 'resizeNode', id, rect: { x: node.x, y: node.y, width, height } }, 'Resize', `size:${id}`)
    },
    [activeTab, ws]
  )

  /**
   * Brings an element into view. Without this a click in the problem list led
   * nowhere as soon as the finding was outside the visible area.
   */
  const revealElement = useCallback(
    (id: ElementId) => {
      const doc = activeTab?.editor.doc
      const node = doc?.nodes[id]
      const edge = doc?.edges[id]
      const point = node
        ? { x: node.x + node.width / 2, y: node.y + node.height / 2 }
        : edge && doc
          ? (() => {
              const a = doc.nodes[edge.source]
              const b = doc.nodes[edge.target]
              if (!a || !b) return null
              return { x: (a.x + b.x) / 2 + 40, y: (a.y + b.y) / 2 + 30 }
            })()
          : null
      if (!point || canvasSize.width === 0) return
      ws.setViewport((vp) => ({
        ...vp,
        x: canvasSize.width / 2 - point.x * vp.scale,
        y: canvasSize.height / 2 - point.y * vp.scale
      }))
    },
    [activeTab, canvasSize, ws]
  )

  const setElementType = useCallback(
    (id: ElementId, type: string) => ws.run({ kind: 'setType', id, type }, 'Change variant'),
    [ws]
  )

  const setDocumentAttrs = useCallback(
    (attrs: Attrs, label: string) => ws.run({ kind: 'setDocumentAttrs', attrs }, label),
    [ws]
  )

  const setElementAttrs = useCallback(
    (id: ElementId, attrs: Attrs, label: string, coalesceKey?: string) => {
      ws.run({ kind: 'setAttrs', id, attrs }, label, coalesceKey)
    },
    [ws]
  )

  // Semantic validation runs along with every change. It is pure and fast
  // enough not to need a trigger of its own.
  const problems = useMemo(
    () => (pack && activeTab ? pack.validate(activeTab.editor.doc) : []),
    [pack, activeTab]
  )

  // A new model is created in the language currently being worked in.
  const newModel = useCallback(() => ws.open(activeTab?.language ?? 'bpmn'), [activeTab, ws])

  /**
   * Transform an EPC into a Petri net.
   *
   * The real gain of the shared core: afterwards a process chain can be played
   * through and -- via the PNML export -- formally checked for deadlocks.
   */
  const transformToPetri = useCallback(async () => {
    if (!activeTab) return
    if (activeTab.language !== 'epc') {
      await window.desktop?.message({
        type: 'warning',
        message: 'Only an event-driven process chain can be converted into a Petri net'
      })
      return
    }
    const { document, warnings } = epcToPetri(activeTab.editor.doc, activeTab.title)
    ws.adopt(`${activeTab.title} (Petri net)`, document, null)
    if (warnings.length > 0) {
      await window.desktop?.message({
        type: 'warning',
        message: 'Converted — with limitations in some places',
        detail: warnings.slice(0, 10).join('\n')
      })
    }
  }, [activeTab, ws])

  /**
   * The plus sign asks for the language as soon as there is more than one --
   * via the native menu instead of a window of our own.
   */
  const newModelChoosing = useCallback(async () => {
    const available = LANGUAGES.filter((l) => l.status === 'building')
    if (available.length <= 1) {
      newModel()
      return
    }
    const chosen = await window.desktop?.contextMenu(
      available.map((l) => ({ id: l.id, label: `${l.fullName} — ${l.name}${l.preview ? ' (in progress)' : ''}` }))
    )
    if (chosen) ws.open(chosen as LanguageId)
  }, [newModel, ws])

  // --- Simulation -----------------------------------------------------------
  const sim = pack?.simulation
  const simState = activeTab?.simulation ?? null
  const simEnabled = useMemo(
    () => (sim && simState && activeTab ? sim.enabled(activeTab.editor.doc, simState) : []),
    [activeTab, sim, simState]
  )
  const simOverlay = useMemo(
    () => (sim && simState && activeTab ? sim.overlay(activeTab.editor.doc, simState, simEnabled) : undefined),
    [activeTab, sim, simEnabled, simState]
  )
  const simFireable = useMemo(() => new Set(simEnabled), [simEnabled])

  const toggleSimulation = useCallback(() => {
    if (!sim || !activeTab) return
    ws.setSimulation(simState ? null : sim.initial(activeTab.editor.doc))
  }, [activeTab, sim, simState, ws])

  const fireElement = useCallback(
    (id: ElementId) => {
      if (!sim || !simState || !activeTab) return
      ws.setSimulation(sim.fire(activeTab.editor.doc, simState, id))
    },
    [activeTab, sim, simState, ws]
  )

  /** A step without a choice: the first enabled transition. */
  const stepSimulation = useCallback(() => {
    const first = simEnabled[0]
    if (first) fireElement(first)
  }, [fireElement, simEnabled])


  /**
   * Closes a tab and asks first if changes are unsaved. Without this question
   * a misclick on the cross would be irretrievable -- undo no longer helps
   * there.
   */
  const closeTab = useCallback(
    async (id: string) => {
      const tab = ws.tabs.find((t) => t.id === id)
      if (!tab || !isDirty(tab)) {
        ws.close(id)
        return
      }
      const reply = await window.desktop?.confirm({
        message: `“${tab.title}” has unsaved changes.`,
        detail: 'Do you want to save them before closing?',
        buttons: ['Save', 'Don’t Save', 'Cancel'],
        defaultId: 0,
        cancelId: 2
      })
      if (reply === 2 || reply === undefined) return
      // If the file dialog is cancelled, the tab stays open.
      if (reply === 0 && !(await filesRef.current.save(false, tab))) return
      ws.close(id)
    },
    [ws]
  )

  const ai = useMcp(ws, settings.customElements)
  // Remember the first connection of an AI program: from then on the setup is only in the settings.
  const aiActive = ai.status?.lastActivity != null
  useEffect(() => {
    if (aiActive && settingsLoaded && !settings.aiConnected) updateSettings({ aiConnected: true })
  }, [aiActive, settingsLoaded, settings.aiConnected, updateSettings])

  const files = useFileCommands({
    activeTab,
    pack,
    adopt: ws.adopt,
    markSaved: ws.markSaved,
    setPath: ws.setPath
  })

  // Dragging files into the window: catch it in the whole window, otherwise
  // Chromium loads the file in place of the app and open models would be gone.
  const { openDropped } = files
  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'copy'
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      for (const file of Array.from(e.dataTransfer!.files)) void openDropped(file)
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [openDropped])

  // The close flow needs the file commands, which must not know about it --
  // hence via a ref instead of a dependency.
  const filesRef = useRef(files)
  filesRef.current = files

  /**
   * The window title names the open model. On both systems it shows up in
   * window management -- without it all windows are called the same.
   */
  useEffect(() => {
    document.title = activeTab ? `${activeTab.title} — Parallax` : 'Parallax'
  }, [activeTab])

  /**
   * Recovery after a crash. Saving only resumes once it has run -- otherwise
   * the first, empty state would delete the backup before it is read.
   */
  const [restored, setRestored] = useState(false)
  const recoveryStarted = useRef(false)
  useEffect(() => {
    if (recoveryStarted.current) return
    recoveryStarted.current = true
    void (async () => {
      const list = (await window.desktop?.readRecovery()) ?? []
      let count = 0
      for (const entry of list) {
        try {
          const { title, document } = parse(entry.content)
          ws.adopt(title, document, entry.path, true)
          count += 1
        } catch (error) {
          console.error('Recovery skipped:', error)
        }
      }
      setRestored(true)
      if (count > 0) {
        await window.desktop?.message({
          type: 'info',
          message: count === 1 ? 'A model was restored.' : `${count} models were restored.`,
          detail: 'Parallax did not quit properly last time. The unsaved changes have been reopened.'
        })
      }
    })()
  }, [ws])

  /**
   * Keep storing unsaved models so a crash costs nothing.
   * Panning, zooming and selecting change ws.tabs too -- it is only written
   * when document, title or path have changed. The first run always writes,
   * so unreadable leftovers do not linger.
   */
  const lastSaved = useRef<readonly unknown[] | null>(null)
  useEffect(() => {
    if (!restored) return
    const unsaved = ws.tabs.filter(isDirty)
    const snapshot = unsaved.flatMap((t) => [t.editor.doc, t.title, t.path])
    const before = lastSaved.current
    if (before && before.length === snapshot.length && snapshot.every((v, i) => v === before[i])) return
    const timer = setTimeout(() => {
      lastSaved.current = snapshot
      void window.desktop?.writeRecovery(
        unsaved.map((t) => ({ path: t.path, content: serialize(t.title, t.editor.doc) }))
      )
    }, 1000)
    return () => clearTimeout(timer)
  }, [restored, ws.tabs])

  /** Count unsaved models so the main process asks on quit. */
  useEffect(() => {
    window.desktop?.reportDirtyCount(ws.tabs.filter(isDirty).length)
  }, [ws.tabs])

  // --- Commands from the app menu --------------------------------------------
  useEffect(() => {
    return window.desktop?.onMenuAction((action) => {
      switch (action) {
        case 'file.new': newModel(); break
        case 'file.open': void files.open(); break
        case 'file.save': void files.save(false); break
        case 'file.saveAs': void files.save(true); break
        case 'file.importBpmn': void files.importBpmn(); break
        case 'export.svg': void files.exportSvg(); break
        case 'export.png': void files.exportPng(); break
        case 'export.pdf': void files.exportPdf(); break
        case 'export.bpmn': void files.exportBpmn(); break
        case 'export.pnml': void files.exportPnml(); break
        case 'export.epml': void files.exportEpml(); break
        case 'export.sql': void files.exportSql(); break
        case 'file.importPnml': void files.importPnml(); break
        case 'file.importEpml': void files.importEpml(); break
        case 'tab.close': if (activeTab) void closeTab(activeTab.id); break
        case 'edit.undo': ws.undo(); break
        case 'edit.redo': ws.redo(); break
        case 'edit.cut': void work.cut(); break
        case 'edit.copy': void work.copy(); break
        case 'edit.paste': void work.paste(); break
        case 'edit.duplicate': work.duplicate(); break
        case 'edit.rename': renameSelection(); break
        case 'edit.delete': deleteSelection(); break
        case 'edit.selectAll': selectAll(); break
        case 'edit.toFront': work.reorder(true); break
        case 'edit.toBack': work.reorder(false); break
        case 'view.zoomIn': zoomByStep(ZOOM_STEP); break
        case 'view.zoomOut': zoomByStep(1 / ZOOM_STEP); break
        case 'view.zoomReset': resetZoom(); break
        case 'view.zoomFit': zoomToFit(); break
        case 'transform.toPetri': void transformToPetri(); break
        case 'view.toggleGrid': toggleGrid(); break
        case 'app.settings': setSettingsOpen(true); break
        case 'view.aiPanel': setAiOpen((isOpen) => !isOpen); break
      }
    })
  }, [activeTab, work, files, deleteSelection, newModel, renameSelection, resetZoom, selectAll, toggleGrid, transformToPetri, ws, zoomByStep, zoomToFit])

  // --- Keyboard -------------------------------------------------------------
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // The target of a key event is not necessarily an element (e.g. with window
      // as the target) -- without this check the handler bails out.
      const target = e.target
      const inTextField =
        target instanceof HTMLElement && target.matches('input, textarea, [contenteditable]')

      if (e.key === 'Escape') {
        // First deselect the tool, then the simulation, then the selection -- that
        // is the order in which one expects to back out.
        if (inTextField && target instanceof HTMLElement) target.blur()
        else if (tool) setTool(null)
        else if (simState) ws.setSimulation(null)
        else ws.setSelection([])
        return
      }

      // In input fields the keyboard belongs to the field: there Ctrl+Z must undo
      // the text, not the model.
      if (inTextField) return

      if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault()
        ws.cycle(e.shiftKey ? -1 : 1)
        return
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteSelection()
        return
      }

      if (e.key === 'F2') {
        e.preventDefault()
        renameSelection()
        return
      }

      // Arrow keys move the selection. Alt makes it pixel-precise, Shift moves in
      // larger steps.
      if (!e.metaKey && !e.ctrlKey && e.key.startsWith('Arrow')) {
        const step = e.altKey ? 1 : e.shiftKey ? settings.grid.size * 5 : settings.grid.size
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        if (dx !== 0 || dy !== 0) {
          e.preventDefault()
          nudge(dx, dy)
        }
        return
      }

      const mod = e.metaKey || e.ctrlKey
      if (!mod) return

      const key = e.key.toLowerCase()
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) ws.redo()
        else ws.undo()
      } else if (key === 'x') {
        e.preventDefault()
        void work.cut()
      } else if (key === 'c') {
        e.preventDefault()
        void work.copy()
      } else if (key === 'v') {
        e.preventDefault()
        void work.paste()
      } else if (key === 'd') {
        e.preventDefault()
        work.duplicate()
      } else if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        work.reorder(e.key === 'ArrowUp')
      } else if (key === 'a') {
        e.preventDefault()
        selectAll()
      } else if (e.key === ',') {
        e.preventDefault()
        setSettingsOpen(true)
      } else if (key === 'g' && e.shiftKey) {
        e.preventDefault()
        toggleGrid()
      } else if (e.key === '0') {
        e.preventDefault()
        if (e.shiftKey) zoomToFit()
        else resetZoom()
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        zoomByStep(ZOOM_STEP)
      } else if (e.key === '-') {
        e.preventDefault()
        zoomByStep(1 / ZOOM_STEP)
      } else if (/^[1-9]$/.test(e.key)) {
        e.preventDefault()
        const tab = ws.tabs[Number(e.key) - 1]
        if (tab) ws.activate(tab.id)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    work,
    deleteSelection,
    nudge,
    renameSelection,
    resetZoom,
    selectAll,
    settings.grid.size,
    simState,
    tool,
    toggleGrid,
    ws,
    zoomByStep,
    zoomToFit
  ])

  /**
   * Native context menu. Its content depends on what was clicked -- on empty
   * canvas, cut and delete have no business being there.
   */
  const handleContextMenu = useCallback(
    async (info: { target: ElementId | null; world: Point }) => {
      const hasSelection = (activeTab?.selection.length ?? 0) > 0
      const single = activeTab?.selection.length === 1
      const items = info.target
        ? [
            { id: 'rename', label: 'Rename', accelerator: 'F2', enabled: single },
            { type: 'separator' as const },
            { id: 'cut', label: 'Cut', accelerator: 'CmdOrCtrl+X', enabled: hasSelection },
            { id: 'copy', label: 'Copy', accelerator: 'CmdOrCtrl+C', enabled: hasSelection },
            { id: 'duplicate', label: 'Duplicate', accelerator: 'CmdOrCtrl+D', enabled: hasSelection },
            { id: 'delete', label: 'Delete', accelerator: 'Delete', enabled: hasSelection },
            { type: 'separator' as const },
            { id: 'front', label: 'Bring to Front' },
            { id: 'back', label: 'Send to Back' }
          ]
        : [
            { id: 'paste', label: 'Paste', accelerator: 'CmdOrCtrl+V' },
            { type: 'separator' as const },
            { id: 'selectAll', label: 'Select All', accelerator: 'CmdOrCtrl+A' }
          ]

      const chosen = await window.desktop?.contextMenu(items)
      switch (chosen) {
        case 'rename': renameSelection(); break
        case 'cut': void work.cut(); break
        case 'copy': void work.copy(); break
        case 'duplicate': work.duplicate(); break
        case 'delete': deleteSelection(); break
        case 'front': work.reorder(true); break
        case 'back': work.reorder(false); break
        // Insert at the pointer, not just anywhere -- the right click set the place.
        case 'paste': void work.paste(info.world); break
        case 'selectAll': selectAll(); break
      }
    },
    [activeTab, work, deleteSelection, renameSelection, selectAll]
  )

  const paletteWidth = panelPreview.palette ?? settings.panels.palette
  const inspectorWidth = panelPreview.inspector ?? settings.panels.inspector

  const commitPanel = useCallback(
    (side: 'palette' | 'inspector', width: number) => {
      updateSettings({ panels: { ...settings.panels, [side]: width } })
      setPanelPreview((v) => ({ ...v, [side]: undefined }))
    },
    [settings.panels, updateSettings]
  )

  const doc = activeTab?.editor.doc
  const elementCount = doc ? doc.nodeOrder.length + doc.edgeOrder.length : 0
  const errorCount = problems.reduce((n, p) => n + (p.severity === 'error' ? 1 : 0), 0)
  const warningCount = problems.length - errorCount

  return (
    <div className="app">
      <TitleBar
        tabs={ws.tabs}
        activeId={activeTab?.id ?? null}
        platform={platform}
        onActivate={ws.activate}
        onClose={(id) => void closeTab(id)}
        onNew={() => void newModelChoosing()}
        onHome={ws.goHome}
      />

      <main
        className="workspace"
        data-empty={!activeTab}
        data-ai={aiOpen}
        style={
          {
            '--palette-width': `${paletteWidth}px`,
            '--inspector-width': `${inspectorWidth}px`
          } as CSSProperties
        }
      >
        {activeTab && pack ? (
          <>
            <aside className="sidebar sidebar--left" aria-label="Tools">
              <div className="sidebar__scroll">
                <Palette pack={pack} doc={activeTab.editor.doc} tool={tool} onToolChange={setTool} />
              </div>
              <Resizer
                side="left"
                width={paletteWidth}
                min={PANEL_LIMITS.palette.min}
                max={PANEL_LIMITS.palette.max}
                reset={PANEL_LIMITS.palette.default}
                label="Width of the tool bar"
                onPreview={(w) => setPanelPreview((v) => ({ ...v, palette: w }))}
                onCommit={(w) => commitPanel('palette', w)}
              />
            </aside>

            <Canvas
              // Switching tabs resets running gestures.
              key={activeTab.id}
              tab={activeTab}
              pack={pack}
              gridVisible={settings.grid.visible}
              gridSize={settings.grid.size}
              snapToGrid={settings.grid.snap}
              tool={tool}
              onViewportChange={ws.setViewport}
              onSizeChange={handleSizeChange}
              onSelectionChange={ws.setSelection}
              onCommand={ws.run}
              onToolConsumed={() => setTool(null)}
              onContextMenu={handleContextMenu}
              editRequest={editRequest}
              overlay={simOverlay}
              simulating={simState !== null}
              fireable={simFireable}
              onFire={fireElement}
            >
              {sim && simState && (
                <SimulationBar
                  summary={sim.summary(activeTab.editor.doc, simState, simEnabled)}
                  deadlocked={simEnabled.length === 0}
                  onStep={stepSimulation}
                  onReset={() => ws.setSimulation(sim.initial(activeTab.editor.doc))}
                  onStop={() => ws.setSimulation(null)}
                />
              )}
            </Canvas>
            <aside className="sidebar sidebar--right" aria-label="Properties">
              <div className="sidebar__scroll">
                <Inspector
                  tab={activeTab}
                  pack={pack}
                  problems={problems}
                  onRenameModel={ws.rename}
                  onCommitName={(id, title) => {
                    const tab = ws.tabs.find((t) => t.id === id)
                    if (tab) void files.renameFile(tab, title)
                  }}
                  onSetAttrs={setElementAttrs}
                  onSetDocumentAttrs={setDocumentAttrs}
                  onResize={resizeElement}
                  onSetType={setElementType}
                  onSelect={(ids) => {
                    ws.setSelection(ids)
                    if (ids.length === 1) revealElement(ids[0]!)
                  }}
                />
              </div>
              <Resizer
                side="right"
                width={inspectorWidth}
                min={PANEL_LIMITS.inspector.min}
                max={PANEL_LIMITS.inspector.max}
                reset={PANEL_LIMITS.inspector.default}
                label="Width of the properties panel"
                onPreview={(w) => setPanelPreview((v) => ({ ...v, inspector: w }))}
                onCommit={(w) => commitPanel('inspector', w)}
              />
            </aside>
          </>
        ) : (
          <Welcome onOpen={ws.open} />
        )}
        {aiOpen && (
          <aside className="sidebar sidebar--right sidebar--ai" aria-label="AI">
            <AiPanel status={ai.status} activity={ai.activity} connected={settings.aiConnected} />
          </aside>
        )}
      </main>

      {settingsOpen && (
        <SettingsSheet
          settings={settings}
          onChange={updateSettings}
          onClose={() => setSettingsOpen(false)}
          mcpUrl={ai.status?.url ?? ''}
        />
      )}

      <StatusBar
        hasModel={activeTab !== null}
        zoom={activeTab?.viewport.scale ?? 1}
        gridVisible={settings.grid.visible}
        elementCount={elementCount}
        selectedCount={activeTab?.selection.length ?? 0}
        errorCount={errorCount}
        warningCount={warningCount}
        canSimulate={sim !== undefined}
        simulating={simState !== null}
        onToggleSimulation={toggleSimulation}
        onZoomIn={() => zoomByStep(ZOOM_STEP)}
        onZoomOut={() => zoomByStep(1 / ZOOM_STEP)}
        onZoomReset={resetZoom}
        onToggleGrid={toggleGrid}
        aiOpen={aiOpen}
        aiState={ai.status?.state ?? 'starting'}
        onToggleAi={() => setAiOpen((isOpen) => !isOpen)}
      />
    </div>
  )
}
