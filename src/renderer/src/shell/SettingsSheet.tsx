import { useEffect, useState } from 'react'
import { customShape } from '../language/custom'
import { LANGUAGES, type LanguageId } from '../state/languages'
import { AiSetup } from './AiPanel'
import {
  BASE_SHAPES,
  type BaseShape,
  type CustomElement,
  GRID_SIZES,
  type Settings,
  TINTS,
  type ThemeSetting,
  type TintKey,
  newCustomId
} from '../state/settings'

/**
 * Settings.
 *
 * As a sheet over the UI instead of a window of its own: the settings refer
 * to what can be seen behind them, and a second window would be unusual on
 * Windows anyway. Changes take effect immediately and are saved immediately
 * -- a "Save" button would only be a hurdle here.
 */

const THEMES: { key: ThemeSetting; label: string; hint: string }[] = [
  { key: 'system', label: 'System', hint: 'Follows the operating system setting' },
  { key: 'light', label: 'Light', hint: 'Always light appearance' },
  { key: 'dark', label: 'Dark', hint: 'Always dark appearance' }
]

function Preview({ element }: { element: CustomElement }) {
  const shape = customShape(element)
  const field = 76
  const scale = Math.min((field - 12) / element.width, (field - 12) / element.height)
  return (
    <svg width={field} height={field} viewBox={`0 0 ${field} ${field}`} aria-hidden="true">
      <g
        transform={`translate(${(field - element.width * scale) / 2} ${(field - element.height * scale) / 2}) scale(${scale})`}
      >
        {shape.render(
          {
            id: 'preview',
            type: 'preview',
            x: 0,
            y: 0,
            width: element.width,
            height: element.height,
            parent: null,
            attachedTo: null,
            attrs: {}
          },
          // The preview needs no document.
          { language: element.language, attrs: {}, nodes: {}, edges: {}, nodeOrder: [], edgeOrder: [] }
        )}
      </g>
    </svg>
  )
}

function ElementEditor({
  draft,
  onChange,
  onSave,
  onCancel
}: {
  draft: CustomElement
  onChange: (e: CustomElement) => void
  onSave: () => void
  onCancel: () => void
}) {
  const languages = LANGUAGES.filter((l) => l.status === 'building')
  return (
    <div className="custom__editor">
      <div className="custom__editor-head">
        <Preview element={draft} />
        <div className="custom__editor-fields">
          <label className="field">
            <span className="field__label">Name</span>
            <input
              className="field__input"
              value={draft.label}
              autoFocus
              onChange={(e) => onChange({ ...draft, label: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="field__label">Language</span>
            <select
              className="field__input field__select"
              value={draft.language}
              onChange={(e) => onChange({ ...draft, language: e.target.value as LanguageId })}
            >
              {languages.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.fullName}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="custom__row">
        <label className="field">
          <span className="field__label">Base shape</span>
          <select
            className="field__input field__select"
            value={draft.base}
            onChange={(e) => onChange({ ...draft, base: e.target.value as BaseShape })}
          >
            {BASE_SHAPES.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Label</span>
          <select
            className="field__input field__select"
            value={draft.labelPlacement}
            onChange={(e) =>
              onChange({ ...draft, labelPlacement: e.target.value as 'inside' | 'below' })
            }
          >
            <option value="inside">Inside the shape</option>
            <option value="below">Below</option>
          </select>
        </label>
      </div>

      <div className="custom__row">
        <label className="field">
          <span className="field__label">Width</span>
          <input
            className="field__input"
            type="number"
            min={20}
            max={600}
            value={draft.width}
            onChange={(e) => onChange({ ...draft, width: Number(e.target.value) || 20 })}
          />
        </label>
        <label className="field">
          <span className="field__label">Height</span>
          <input
            className="field__input"
            type="number"
            min={20}
            max={600}
            value={draft.height}
            onChange={(e) => onChange({ ...draft, height: Number(e.target.value) || 20 })}
          />
        </label>
      </div>

      <div className="field">
        <span className="field__label">Colour</span>
        <div className="tints">
          {TINTS.map((t) => (
            <button
              key={t.key}
              className="tint"
              style={{ background: t.css }}
              data-active={draft.tint === t.key}
              title={t.label}
              aria-label={t.label}
              onClick={() => onChange({ ...draft, tint: t.key as TintKey })}
            />
          ))}
        </div>
      </div>

      <div className="custom__actions">
        <button className="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="button button--primary" onClick={onSave} disabled={draft.label.trim() === ''}>
          Apply
        </button>
      </div>
    </div>
  )
}

export function SettingsSheet({
  settings,
  onChange,
  onClose,
  mcpUrl
}: {
  settings: Settings
  onChange: (partial: Partial<Settings>) => void
  onClose: () => void
  mcpUrl: string
}) {
  const [draft, setDraft] = useState<CustomElement | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const saveElement = () => {
    if (!draft) return
    const rest = settings.customElements.filter((e) => e.id !== draft.id)
    onChange({ customElements: [...rest, draft] })
    setDraft(null)
  }

  return (
    <div className="sheet__scrim" onPointerDown={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-label="Settings"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header className="sheet__head">
          <h2 className="t-heading">Settings</h2>
          <button className="sheet__close" onClick={onClose} aria-label="Close" title="Close (Esc)">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className="sheet__body">
          <section className="sheet__section">
            <h3 className="t-section">Appearance</h3>
            <div className="segmented" role="radiogroup" aria-label="Appearance">
              {THEMES.map((t) => (
                <button
                  key={t.key}
                  role="radio"
                  aria-checked={settings.theme === t.key}
                  data-active={settings.theme === t.key}
                  title={t.hint}
                  onClick={() => onChange({ theme: t.key })}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className="t-caption sheet__hint">
              The setting also applies to the operating system’s menus and dialogs.
            </p>
          </section>

          <section className="sheet__section">
            <h3 className="t-section">Raster</h3>
            <label className="toggle">
              <input
                type="checkbox"
                checked={settings.grid.visible}
                onChange={(e) => onChange({ grid: { ...settings.grid, visible: e.target.checked } })}
              />
              <span>Show grid</span>
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={settings.grid.snap}
                onChange={(e) => onChange({ grid: { ...settings.grid, snap: e.target.checked } })}
              />
              <span>Snap to grid</span>
            </label>
            <label className="field">
              <span className="field__label">Grid size</span>
              <select
                className="field__input field__select"
                value={settings.grid.size}
                onChange={(e) => onChange({ grid: { ...settings.grid, size: Number(e.target.value) } })}
              >
                {GRID_SIZES.map((g) => (
                  <option key={g} value={g}>
                    {g} Punkte
                  </option>
                ))}
              </select>
            </label>
          </section>

          <section className="sheet__section">
            <h3 className="t-section">Connect AI</h3>
            <AiSetup url={mcpUrl} />
          </section>

          <section className="sheet__section">
            <h3 className="t-section">Custom elements</h3>
            <p className="t-caption sheet__hint">
              For symbols a notation needs in practice but does not provide. Custom elements are
              exempt from semantic validation — Parallax cannot know what they mean.
            </p>

            {settings.customElements.length > 0 && (
              <ul className="custom__list">
                {settings.customElements.map((e) => (
                  <li key={e.id}>
                    <Preview element={e} />
                    <span className="custom__name">
                      {e.label}
                      <span className="t-caption"> · {LANGUAGES.find((l) => l.id === e.language)?.name}</span>
                    </span>
                    <button className="button button--small" onClick={() => setDraft(e)}>
                      Edit
                    </button>
                    <button
                      className="button button--small"
                      onClick={() =>
                        onChange({ customElements: settings.customElements.filter((x) => x.id !== e.id) })
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {draft ? (
              <ElementEditor
                draft={draft}
                onChange={setDraft}
                onSave={saveElement}
                onCancel={() => setDraft(null)}
              />
            ) : (
              <button
                className="button"
                onClick={() =>
                  setDraft({
                    id: newCustomId(),
                    language: 'bpmn',
                    label: '',
                    base: 'roundRect',
                    width: 100,
                    height: 70,
                    tint: 'blue',
                    labelPlacement: 'inside'
                  })
                }
              >
                Create element
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
