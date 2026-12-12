import { type Command, execute } from './commands'
import type { ModelDocument } from './types'

/**
 * Undo and redo.
 *
 * The history stores not states but the *inverse commands*. That costs
 * almost no memory, even for large models, and is the reason every change
 * has to go through a command: whatever bypasses it would be irreversible.
 */

export interface HistoryEntry {
  command: Command
  /** Label for the menu, e.g. "Move task". */
  label: string
  /**
   * Coalescing key. Consecutive changes with the same key form a single step
   * -- otherwise every typed letter would be its own undo step.
   */
  coalesceKey?: string
}

export interface EditorState {
  doc: ModelDocument
  past: readonly HistoryEntry[]
  future: readonly HistoryEntry[]
}

/** Older steps drop out at the back. */
export const HISTORY_LIMIT = 200

export function initialState(doc: ModelDocument): EditorState {
  return { doc, past: [], future: [] }
}

export function commit(
  state: EditorState,
  command: Command,
  label: string,
  coalesceKey?: string
): EditorState {
  const { doc, inverse } = execute(state.doc, command)
  const last = state.past.at(-1)

  // Continuation of the same action: keep the original inverse, so that one
  // undo goes back before the whole input.
  if (coalesceKey !== undefined && last?.coalesceKey === coalesceKey) {
    return { doc, past: state.past, future: [] }
  }

  const past = [...state.past, { command: inverse, label, coalesceKey }].slice(-HISTORY_LIMIT)
  // A new step invalidates the current redo path.
  return { doc, past, future: [] }
}

export function undo(state: EditorState): EditorState {
  const entry = state.past.at(-1)
  if (!entry) return state
  const { doc, inverse } = execute(state.doc, entry.command)
  return {
    doc,
    past: state.past.slice(0, -1),
    future: [...state.future, { command: inverse, label: entry.label }]
  }
}

export function redo(state: EditorState): EditorState {
  const entry = state.future.at(-1)
  if (!entry) return state
  const { doc, inverse } = execute(state.doc, entry.command)
  return {
    doc,
    past: [...state.past, { command: inverse, label: entry.label }],
    future: state.future.slice(0, -1)
  }
}

export function canUndo(state: EditorState): boolean {
  return state.past.length > 0
}

export function canRedo(state: EditorState): boolean {
  return state.future.length > 0
}

export function undoLabel(state: EditorState): string | null {
  return state.past.at(-1)?.label ?? null
}

export function redoLabel(state: EditorState): string | null {
  return state.future.at(-1)?.label ?? null
}
