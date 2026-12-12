import { useEffect, useRef, useState } from 'react'
import { withCustomElements } from '../language/custom'
import { packFor } from '../language/registry'
import { execute } from '../model/commands'
import { LANGUAGES, type LanguageId, getLanguage } from '../state/languages'
import type { CustomElement } from '../state/settings'
import { type TabState, isDirty, type useWorkspace } from '../state/useWorkspace'
import { applyOperations, describeLanguage, normalizeOperation, snapshot } from './edit'

/** An entry in the activity list of the AI sidebar. */
export interface AiActivity {
  id: number
  time: number
  modelTitle: string
  summary: string
  warnings: string[]
}

type Workspace = ReturnType<typeof useWorkspace>
export type McpStatus = Awaited<ReturnType<Window['desktop']['mcpStatus']>>
type McpResult = Awaited<ReturnType<Parameters<Window['desktop']['onMcpCall']>[0]>>

const error = (message: string): McpResult => ({ ok: false, message })

/**
 * Answers the tool calls of an AI program (see main/mcp.ts).
 *
 * The latest state is always read: calls arrive at arbitrary times, the
 * workspace lives in a ref instead of in the closure of the once
 * registered handler.
 */
export function useMcp(ws: Workspace, customElements: readonly CustomElement[]) {
  const [status, setStatus] = useState<McpStatus | null>(null)
  const [activity, setActivity] = useState<AiActivity[]>([])
  const current = useRef({ ws, customElements })
  current.current = { ws, customElements }

  useEffect(() => {
    const desktop = window.desktop
    if (!desktop) return
    void desktop.mcpStatus().then(setStatus)
    const withoutStatus = desktop.onMcpStatus(setStatus)

    let nextNumber = 1
    const record = (entry: Omit<AiActivity, 'id' | 'time'>) =>
      // The list does not grow without bound: the last 50 are enough to follow along.
      setActivity((list) => [{ ...entry, id: nextNumber++, time: Date.now() }, ...list].slice(0, 50))

    const packOf = (language: LanguageId) =>
      withCustomElements(packFor(language), current.current.customElements)

    const tabFor = (args: Record<string, unknown>): TabState | string => {
      const { tabs, activeTab } = current.current.ws
      const wanted = typeof args['model_id'] === 'string' ? args['model_id'] : null
      if (wanted) return tabs.find((t) => t.id === wanted) ?? `No open model with id ${wanted}. Call list_models.`
      return activeTab ?? 'No model is open. Create one with create_model.'
    }

    const withoutCalls = desktop.onMcpCall(async (name, rawArgs) => {
      const args = typeof rawArgs === 'object' && rawArgs !== null ? (rawArgs as Record<string, unknown>) : {}
      const { ws: w } = current.current

      switch (name) {
        case 'list_models':
          return {
            ok: true,
            data: w.tabs.map((t) => ({
              id: t.id,
              title: t.title,
              language: t.language,
              language_name: getLanguage(t.language).fullName,
              work_in_progress: getLanguage(t.language).preview,
              active: t.id === w.activeTab?.id,
              unsaved: isDirty(t),
              elements: t.editor.doc.nodeOrder.length + t.editor.doc.edgeOrder.length
            }))
          }

        case 'get_model': {
          const tab = tabFor(args)
          if (typeof tab === 'string') return error(tab)
          const pack = packOf(tab.language)
          return {
            ok: true,
            data: {
              id: tab.id,
              title: tab.title,
              language: tab.language,
              ...describeLanguage(pack),
              model: snapshot(tab.editor.doc),
              problems: pack.validate(tab.editor.doc).map((p) => ({ severity: p.severity, element_id: p.elementId, message: p.message }))
            }
          }
        }

        case 'edit_model': {
          const tab = tabFor(args)
          if (typeof tab === 'string') return error(tab)
          if (!Array.isArray(args['operations'])) return error('operations must be an array.')
          const summary = typeof args['summary'] === 'string' && args['summary'].trim() ? args['summary'].trim() : 'Model changed'
          const pack = packOf(tab.language)
          const { command, created, warnings } = applyOperations(
            tab.editor.doc,
            pack,
            args['operations'].map(normalizeOperation)
          )
          const after = command ? execute(tab.editor.doc, command).doc : tab.editor.doc
          if (command) {
            w.runOn(tab.id, command, `AI: ${summary}`)
            // Live means: seeing the change, not just reading about it.
            w.activate(tab.id)
          }
          record({ modelTitle: tab.title, summary: command ? summary : `Nothing changed: ${summary}`, warnings })
          return {
            ok: true,
            data: {
              changed: command !== null,
              created,
              skipped: warnings,
              problems: pack.validate(after).map((p) => ({ severity: p.severity, element_id: p.elementId, message: p.message }))
            }
          }
        }

        case 'create_model': {
          const language = LANGUAGES.find((l) => l.id === args['language'])
          if (!language) return error(`Unknown language. Use one of: ${LANGUAGES.map((l) => l.id).join(', ')}.`)
          const id = w.open(language.id)
          if (!id) return error(`${language.fullName} cannot be opened yet.`)
          const title = typeof args['title'] === 'string' && args['title'].trim() ? args['title'].trim() : null
          if (title) w.rename(id, title)
          record({ modelTitle: title ?? language.defaultTitle, summary: `New model (${language.name}) created`, warnings: [] })
          return { ok: true, data: { id, language: language.id, work_in_progress: language.preview } }
        }

        default:
          return error(`Unknown tool ${name}.`)
      }
    })

    return () => {
      withoutStatus()
      withoutCalls()
    }
  }, [])

  return { status, activity }
}
