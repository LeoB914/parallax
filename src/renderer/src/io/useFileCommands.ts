import { useCallback } from 'react'
import type { LanguagePack } from '../language/types'
import type { TabState } from '../state/useWorkspace'
import type { ModelDocument } from '../model/types'
import { bpmnXmlToDocument, documentToBpmnXml } from './bpmn'
import { FILE_EXTENSION, LEGACY_EXTENSION, parse, safeFileName, serialize } from './modelfile'
import { svgToPngBase64 } from './png'
import { documentToSql } from '../language/erm/sql'
import { documentToEpml, epmlToDocument } from './epml'
import { documentToPnml, pnmlToDocument } from './pnml'
import { documentToSvg } from './svg'

/**
 * All file and export commands in one place.
 *
 * Taken out of the app component because otherwise UI and file handling
 * could no longer be told apart. Every command catches its own errors and
 * reports them in a native dialog -- a failed export must never fizzle out
 * silently.
 */

// With the old .msuite extension so files from before the rename still open.
const FILTER_MODEL = [{ name: 'Parallax model', extensions: [FILE_EXTENSION, LEGACY_EXTENSION] }]
const FILTER_BPMN = [{ name: 'BPMN 2.0', extensions: ['bpmn', 'xml'] }]
const FILTER_PNML = [{ name: 'PNML (Petri net)', extensions: ['pnml', 'xml'] }]
const FILTER_EPML = [{ name: 'EPML (EPC)', extensions: ['epml', 'xml'] }]

interface Options {
  activeTab: TabState | null
  pack: LanguagePack | null
  adopt: (title: string, document: ModelDocument, path: string | null) => void
  markSaved: (id: string, path: string) => void
  setPath: (id: string, path: string) => void
}

/** A saved model is named after its file, so a rename in Finder shows up too. */
function titleFromFileName(name: string): string {
  return name.replace(/\.[^.]+$/, '')
}

export function useFileCommands({ activeTab, pack, adopt, markSaved, setPath }: Options) {
  const report = useCallback(
    (type: 'info' | 'warning' | 'error', message: string, detail?: string) =>
      window.desktop?.message({ type, message, detail }),
    []
  )

  /** Takes the always-identical error handling off every command. */
  const guarded = useCallback(
    (was: string, fn: () => Promise<void>) => async () => {
      try {
        await fn()
      } catch (error) {
        await report('error', `${was} failed`, error instanceof Error ? error.message : String(error))
      }
    },
    [report]
  )

  // --- Own format -----------------------------------------------------------

  /**
   * Saves a model. Returns whether it was actually written -- the close flow
   * needs to know whether the file dialog was cancelled.
   *
   * The tab is passed explicitly: when closing it is not necessarily the
   * active one, and a state change does not take effect immediately.
   */
  const save = useCallback(
    async (alwaysAsk: boolean, tab: TabState | null = activeTab): Promise<boolean> => {
      if (!tab) return false
      try {
        const result = await window.desktop.saveFile({
          defaultName: safeFileName(tab.title, FILE_EXTENSION),
          filters: FILTER_MODEL,
          content: serialize(tab.title, tab.editor.doc),
          encoding: 'utf8',
          ...(alwaysAsk || !tab.path ? {} : { path: tab.path })
        })
        if (result.cancelled || !result.path) return false
        markSaved(tab.id, result.path)
        return true
      } catch (error) {
        await report('error', 'Saving failed', error instanceof Error ? error.message : String(error))
        return false
      }
    },
    [activeTab, markSaved, report]
  )

  const open = useCallback(
    guarded('Opening', async () => {
      const result = await window.desktop.openFile(FILTER_MODEL)
      if (result.cancelled || result.content === undefined) return
      const { title, document } = parse(result.content)
      adopt(result.name ? titleFromFileName(result.name) : title, document, result.path ?? null)
    }),
    [adopt, guarded]
  )

  /**
   * Renaming a saved model renames its file, the way document apps on the Mac
   * do. Only the name changes; unsaved edits stay unsaved.
   */
  const renameFile = useCallback(
    async (tab: TabState, title: string) => {
      if (!tab.path) return
      const ext = tab.path.split('.').pop() ?? FILE_EXTENSION
      try {
        const path = await window.desktop.renameFile(tab.path, safeFileName(title, ext))
        if (path !== tab.path) setPath(tab.id, path)
      } catch (error) {
        const text = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error)
        await report('warning', 'Could not rename the file', text)
      }
    },
    [report, setPath]
  )

  /** Opens a model file dragged into the window. */
  const openDropped = useCallback(
    (file: File) =>
      guarded('Opening', async () => {
        const ext = file.name.split('.').pop()?.toLowerCase()
        if (ext !== FILE_EXTENSION && ext !== LEGACY_EXTENSION) {
          await report('info', `“${file.name}” is not a Parallax file`, `Only .${FILE_EXTENSION} files can be opened by dragging.`)
          return
        }
        const { document } = parse(await file.text())
        adopt(titleFromFileName(file.name), document, window.desktop.pathForFile(file) || null)
      })(),
    [adopt, guarded, report]
  )

  // --- Image export ---------------------------------------------------------

  const exportSvg = useCallback(
    guarded('SVG export', async () => {
      if (!activeTab || !pack) return
      const { svg } = documentToSvg(activeTab.editor.doc, pack)
      await window.desktop.saveFile({
        defaultName: safeFileName(activeTab.title, 'svg'),
        filters: [{ name: 'SVG', extensions: ['svg'] }],
        content: svg,
        encoding: 'utf8'
      })
    }),
    [activeTab, guarded, pack]
  )

  const exportPng = useCallback(
    guarded('PNG export', async () => {
      if (!activeTab || !pack) return
      const { svg, width, height } = documentToSvg(activeTab.editor.doc, pack)
      const base64 = await svgToPngBase64(svg, width, height)
      await window.desktop.saveFile({
        defaultName: safeFileName(activeTab.title, 'png'),
        filters: [{ name: 'PNG', extensions: ['png'] }],
        content: base64,
        encoding: 'base64'
      })
    }),
    [activeTab, guarded, pack]
  )

  const exportPdf = useCallback(
    guarded('PDF export', async () => {
      if (!activeTab || !pack) return
      const { svg, width, height } = documentToSvg(activeTab.editor.doc, pack)
      await window.desktop.savePdf({
        svg,
        width,
        height,
        defaultName: safeFileName(activeTab.title, 'pdf')
      })
    }),
    [activeTab, guarded, pack]
  )

  // --- BPMN 2.0 -------------------------------------------------------------

  const exportBpmn = useCallback(
    guarded('BPMN export', async () => {
      if (!activeTab) return
      if (activeTab.language !== 'bpmn') {
        await report('warning', 'Only BPMN models can be exported as BPMN 2.0')
        return
      }
      const { xml, warnings } = await documentToBpmnXml(activeTab.editor.doc, activeTab.title)
      const result = await window.desktop.saveFile({
        defaultName: safeFileName(activeTab.title, 'bpmn'),
        filters: FILTER_BPMN,
        content: xml,
        encoding: 'utf8'
      })
      // Report only after saving -- otherwise the warning comes before a dialog
      // the user might cancel.
      if (!result.cancelled && warnings.length > 0) {
        await report(
          'warning',
          'The file was written, but not everything could be translated',
          warnings.join('\n')
        )
      }
    }),
    [activeTab, guarded, report]
  )

  const importBpmn = useCallback(
    guarded('Importing', async () => {
      const result = await window.desktop.openFile(FILTER_BPMN)
      if (result.cancelled || result.content === undefined) return
      const { document, title, warnings } = await bpmnXmlToDocument(result.content)
      // Deliberately without a path: saving should write our own format and not
      // silently overwrite the imported file.
      adopt(title, document, null)
      if (warnings.length > 0) {
        await report(
          'warning',
          'The model was imported with limitations',
          warnings.slice(0, 12).join('\n')
        )
      }
    }),
    [adopt, guarded, report]
  )

  // --- PNML ------------------------------------------------------------------

  const exportPnml = useCallback(
    guarded('PNML export', async () => {
      if (!activeTab) return
      if (activeTab.language !== 'petri') {
        await report('warning', 'PNML is the exchange format for Petri nets')
        return
      }
      const { xml, warnings } = documentToPnml(activeTab.editor.doc, activeTab.title)
      const result = await window.desktop.saveFile({
        defaultName: safeFileName(activeTab.title, 'pnml'),
        filters: FILTER_PNML,
        content: xml,
        encoding: 'utf8'
      })
      if (!result.cancelled && warnings.length > 0) {
        await report(
          'warning',
          'The file was written, but not everything could be translated',
          warnings.join('\n')
        )
      }
    }),
    [activeTab, guarded, report]
  )

  const importPnml = useCallback(
    guarded('Importing', async () => {
      const result = await window.desktop.openFile(FILTER_PNML)
      if (result.cancelled || result.content === undefined) return
      const { document, title, warnings } = pnmlToDocument(result.content)
      adopt(title, document, null)
      if (warnings.length > 0) {
        await report('warning', 'The net was imported with limitations', warnings.slice(0, 12).join('\n'))
      }
    }),
    [adopt, guarded, report]
  )

  // --- EPML ------------------------------------------------------------------

  const exportEpml = useCallback(
    guarded('EPML export', async () => {
      if (!activeTab) return
      if (activeTab.language !== 'epc') {
        await report('warning', 'EPML is the exchange format for event-driven process chains')
        return
      }
      const { xml, warnings } = documentToEpml(activeTab.editor.doc, activeTab.title)
      const result = await window.desktop.saveFile({
        defaultName: safeFileName(activeTab.title, 'epml'),
        filters: FILTER_EPML,
        content: xml,
        encoding: 'utf8'
      })
      if (!result.cancelled && warnings.length > 0) {
        await report(
          'warning',
          'The file was written, but not everything could be translated',
          warnings.join('\n')
        )
      }
    }),
    [activeTab, guarded, report]
  )

  const importEpml = useCallback(
    guarded('Importing', async () => {
      const result = await window.desktop.openFile(FILTER_EPML)
      if (result.cancelled || result.content === undefined) return
      const { document, title, warnings } = epmlToDocument(result.content)
      adopt(title, document, null)
      if (warnings.length > 0) {
        await report('warning', 'The process chain was imported with limitations', warnings.slice(0, 12).join('\n'))
      }
    }),
    [adopt, guarded, report]
  )

  // --- SQL ---------------------------------------------------------------

  const exportSql = useCallback(
    guarded('SQL export', async () => {
      if (!activeTab) return
      if (activeTab.language !== 'erm') {
        await report('warning', 'An SQL schema can only be derived from an ERM')
        return
      }
      const { sql, warnings } = documentToSql(activeTab.editor.doc, activeTab.title)
      const result = await window.desktop.saveFile({
        defaultName: safeFileName(activeTab.title, 'sql'),
        filters: [{ name: 'SQL', extensions: ['sql'] }],
        content: sql,
        encoding: 'utf8'
      })
      if (!result.cancelled && warnings.length > 0) {
        await report(
          'info',
          'The schema was written — some places need a decision',
          warnings.join('\n')
        )
      }
    }),
    [activeTab, guarded, report]
  )

  return {
    save,
    open,
    openDropped,
    renameFile,
    exportSvg,
    exportPng,
    exportPdf,
    exportBpmn,
    importBpmn,
    exportPnml,
    importPnml,
    exportEpml,
    importEpml,
    exportSql
  }
}
