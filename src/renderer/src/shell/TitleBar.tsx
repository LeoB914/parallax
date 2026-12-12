import { getLanguage } from '../state/languages'
import { type TabState, isDirty } from '../state/useWorkspace'
import iconUrl from '../assets/icon.svg'
import { CloseIcon, PlusIcon } from './Icons'

interface TitleBarProps {
  tabs: readonly TabState[]
  activeId: string | null
  platform: string
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onNew: () => void
  onHome: () => void
}

export function TitleBar({ tabs, activeId, platform, onActivate, onClose, onNew, onHome }: TitleBarProps) {
  return (
    <header className="titlebar" data-platform={platform}>
      {/* Before all tabs: back to the start screen without closing anything. */}
      <button
        className="titlebar__home"
        data-active={activeId === null}
        aria-pressed={activeId === null}
        title="Start screen"
        aria-label="Start screen"
        onPointerDown={onHome}
      >
        <img src={iconUrl} width={20} height={20} alt="" />
      </button>

      <div className="tabstrip" role="tablist" aria-label="Open models">
        {tabs.map((tab) => {
          const language = getLanguage(tab.language)
          const isActive = tab.id === activeId
          const changed = isDirty(tab)
          return (
            <div
              key={tab.id}
              className="tab"
              data-active={isActive}
              role="tab"
              tabIndex={isActive ? 0 : -1}
              aria-selected={isActive}
              title={`${tab.title} — ${language.fullName}${changed ? ' · unsaved' : ''}`}
              // Switching happens on press, not on release: anything else feels sluggish.
              onPointerDown={() => onActivate(tab.id)}
              onAuxClick={(e) => {
                if (e.button === 1) onClose(tab.id)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onActivate(tab.id)
                }
              }}
            >
              <span className="tab__dot" style={{ background: language.hue }} />
              <span className="tab__title">{tab.title}</span>
              {/* Unsaved changes: the dot gives way to the close cross as soon as the
                 pointer touches the tab. */}
              {changed && <span className="tab__unsaved" aria-label="Unsaved changes" />}
              <button
                className="tab__close"
                aria-label={`Close ${tab.title}`}
                title="Close"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  onClose(tab.id)
                }}
              >
                <CloseIcon />
              </button>
            </div>
          )
        })}
      </div>

      {/* Draggable rest of the bar: this is where the window is grabbed. */}
      <div className="titlebar__grip" />

      <button className="titlebar__action" onClick={onNew} aria-label="New model" title="New model (⌘N)">
        <PlusIcon />
      </button>
    </header>
  )
}
