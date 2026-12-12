import { useCallback } from 'react'
import { extractFragment, fragmentToText, insertFragment, isEmpty, parseFragment } from '../io/fragment'
import type { Command } from '../model/commands'
import { deleteElements } from '../model/edits'
import type { ElementId, Point } from '../model/types'
import type { TabState } from './useWorkspace'

/**
 * Cut, copy, paste, duplicate, drawing order.
 *
 * Everything goes through commands and can therefore be undone -- pasting
 * too. The clipboard is the operating system's: a fragment can move between
 * windows with it and, if need be, even be saved into a text file.
 */

/** Offset when pasting without a target point, so the copy does not hide the original. */
const OFFSET = 24

interface Options {
  activeTab: TabState | null
  run: (command: Command, label: string, coalesceKey?: string) => void
  setSelection: (ids: readonly ElementId[]) => void
}

export function useEditCommands({ activeTab, run, setSelection }: Options) {
  const copy = useCallback(async () => {
    if (!activeTab || activeTab.selection.length === 0) return false
    const fragment = extractFragment(activeTab.editor.doc, activeTab.selection)
    if (isEmpty(fragment)) return false
    await window.desktop?.clipboardWrite(fragmentToText(fragment))
    return true
  }, [activeTab])

  const deleteSelection = useCallback(() => {
    if (!activeTab || activeTab.selection.length === 0) return
    run(deleteElements(activeTab.editor.doc, activeTab.selection), 'Delete')
    setSelection([])
  }, [activeTab, run, setSelection])

  const cut = useCallback(async () => {
    if (await copy()) deleteSelection()
  }, [copy, deleteSelection])

  const paste = useCallback(
    async (at?: Point) => {
      if (!activeTab) return
      const text = await window.desktop?.clipboardRead()
      const fragment = text ? parseFragment(text) : null
      if (!fragment || isEmpty(fragment)) return
      if (fragment.language !== activeTab.language) return

      // Paste at the pointer if a point is known -- otherwise slightly offset.
      let offset = { x: OFFSET, y: OFFSET }
      if (at && fragment.nodes.length > 0) {
        const minX = Math.min(...fragment.nodes.map((n) => n.x))
        const minY = Math.min(...fragment.nodes.map((n) => n.y))
        offset = { x: at.x - minX, y: at.y - minY }
      }

      const { command, ids } = insertFragment(fragment, offset)
      run(command, 'Paste')
      setSelection(ids)
    },
    [activeTab, run, setSelection]
  )

  const duplicate = useCallback(() => {
    if (!activeTab || activeTab.selection.length === 0) return
    const fragment = extractFragment(activeTab.editor.doc, activeTab.selection)
    if (isEmpty(fragment)) return
    const { command, ids } = insertFragment(fragment, { x: OFFSET, y: OFFSET })
    run(command, 'Duplicate')
    setSelection(ids)
  }, [activeTab, run, setSelection])

  const selectAll = useCallback(() => {
    if (!activeTab) return
    const doc = activeTab.editor.doc
    setSelection([...doc.nodeOrder, ...doc.edgeOrder])
  }, [activeTab, setSelection])

  /** Drawing order: all the way to the front or to the back. */
  const reorder = useCallback(
    (toFront: boolean) => {
      if (!activeTab) return
      const doc = activeTab.editor.doc
      const node = activeTab.selection.filter((id) => doc.nodes[id])
      if (node.length === 0) return
      const commands: Command[] = node.map((id) => ({
        kind: 'reorderNode',
        id,
        index: toFront ? doc.nodeOrder.length : 0
      }))
      run({ kind: 'batch', commands }, toFront ? 'Bring to Front' : 'Send to Back')
    },
    [activeTab, run]
  )

  return { copy, cut, paste, duplicate, deleteSelection, selectAll, reorder }
}
