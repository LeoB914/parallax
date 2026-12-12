import type { LanguagePack, Problem } from '../language/types'
import type { Attrs, ElementId } from '../model/types'
import { getLanguage } from '../state/languages'
import type { TabState } from '../state/useWorkspace'

interface InspectorProps {
  tab: TabState
  pack: LanguagePack
  problems: readonly Problem[]
  onRenameModel: (id: string, title: string) => void
  /** Name editing finished (blur or Enter): the saved file follows the name. */
  onCommitName: (id: string, title: string) => void
  onSetAttrs: (id: ElementId, attrs: Attrs, label: string, coalesceKey?: string) => void
  onSetDocumentAttrs: (attrs: Attrs, label: string) => void
  onResize: (id: ElementId, width: number, height: number) => void
  onSetType: (id: ElementId, type: string) => void
  onSelect: (ids: readonly ElementId[]) => void
}

export function Inspector({
  tab,
  pack,
  problems,
  onRenameModel,
  onCommitName,
  onSetAttrs,
  onSetDocumentAttrs,
  onResize,
  onSetType,
  onSelect
}: InspectorProps) {
  const language = getLanguage(tab.language)
  const doc = tab.editor.doc
  const single = tab.selection.length === 1 ? tab.selection[0]! : null
  // Look up node and edge separately: that keeps the type distinction
  // unambiguous instead of inferring it from the shape of the object.
  const node = single ? doc.nodes[single] : undefined
  const edge = single ? doc.edges[single] : undefined
  const element = node ?? edge

  const typeLabel = node
    ? (pack.shapes[node.type]?.label ?? node.type)
    : edge
      ? (pack.edges[edge.type]?.label ?? edge.type)
      : ''
  const name = typeof element?.attrs['name'] === 'string' ? (element.attrs['name'] as string) : ''

  return (
    <>
      <section className="sidebar__section">
        <h2 className="t-section sidebar__heading">Model</h2>

        <label className="field">
          <span className="field__label">Name</span>
          <input
            className="field__input"
            value={tab.title}
            spellCheck={false}
            onChange={(e) => onRenameModel(tab.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={(e) => {
              const title = e.target.value.trim() || language.defaultTitle
              if (title !== e.target.value) onRenameModel(tab.id, title)
              onCommitName(tab.id, title)
            }}
          />
        </label>

        <div className="field">
          <span className="field__label">Language</span>
          <div className="field__static">{language.fullName}</div>
        </div>

        {/* What concerns the whole diagram -- in the ERM e.g. the notation. */}
        {pack.renderDocumentProperties?.({
          doc,
          setAttrs: (attrs, label) => onSetDocumentAttrs(attrs, label)
        })}
      </section>

      <section className="sidebar__section">
        <h2 className="t-section sidebar__heading">Selection</h2>

        {tab.selection.length === 0 && <p className="t-caption empty-hint">No element selected.</p>}
        {tab.selection.length > 1 && (
          <p className="t-caption empty-hint">{tab.selection.length} elements selected.</p>
        )}

        {element && (
          <>
            <div className="field">
              <span className="field__label">Type</span>
              <div className="field__static">{typeLabel}</div>
            </div>

            <label className="field">
              <span className="field__label">Label</span>
              <input
                className="field__input"
                value={name}
                spellCheck={false}
                onChange={(e) =>
                  onSetAttrs(element.id, { name: e.target.value }, 'Rename', `name:${element.id}`)
                }
              />
            </label>

            {/* Language-specific fields come from the language pack. */}
            {pack.renderProperties({
              element,
              doc,
              setAttrs: (attrs, label, key) => onSetAttrs(element.id, attrs, label, key),
              resizeTo: (width, height) => onResize(element.id, width, height),
              setType: (type) => onSetType(element.id, type)
            })}
          </>
        )}
      </section>

      <section className="sidebar__section sidebar__section--grow">
        <h2 className="t-section sidebar__heading">
          Validation
          {problems.length > 0 && <span className="badge badge--count">{problems.length}</span>}
        </h2>

        {problems.length === 0 ? (
          <p className="t-caption empty-hint">No problems.</p>
        ) : (
          <ul className="problems">
            {problems.slice(0, 40).map((problem, i) => (
              <li key={`${problem.elementId}-${i}`}>
                <button
                  className="problems__item"
                  data-severity={problem.severity}
                  onClick={() => onSelect([problem.elementId])}
                  title="Select element"
                >
                  <span className="problems__dot" aria-hidden="true" />
                  <span className="problems__text">{problem.message}</span>
                </button>
              </li>
            ))}
            {problems.length > 40 && (
              <li className="t-caption empty-hint">… und {problems.length - 40} weitere</li>
            )}
          </ul>
        )}
      </section>
    </>
  )
}
