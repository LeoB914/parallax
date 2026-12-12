import { GridIcon, ZoomInIcon, ZoomOutIcon } from './Icons'

interface StatusBarProps {
  /** Without an open model there is nothing to zoom -- then the controls stay away. */
  hasModel: boolean
  zoom: number
  gridVisible: boolean
  elementCount: number
  selectedCount: number
  errorCount: number
  warningCount: number
  /** Does the notation have executable meaning? */
  canSimulate: boolean
  simulating: boolean
  onToggleSimulation: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomReset: () => void
  onToggleGrid: () => void
  aiOpen: boolean
  aiState: 'starting' | 'running' | 'error'
  onToggleAi: () => void
}

export function StatusBar({
  hasModel,
  zoom,
  gridVisible,
  elementCount,
  selectedCount,
  errorCount,
  warningCount,
  canSimulate,
  simulating,
  onToggleSimulation,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onToggleGrid,
  aiOpen,
  aiState,
  onToggleAi
}: StatusBarProps) {
  return (
    <footer className="statusbar">
      <span>
        {!hasModel
          ? 'No model open'
          : elementCount === 0
            ? 'Empty model'
            : `${elementCount} ${elementCount === 1 ? 'element' : 'elements'}`}
        {selectedCount > 0 && ` · ${selectedCount} selected`}
      </span>

      {hasModel && (errorCount > 0 || warningCount > 0) && (
        <span className="statusbar__checks">
          {errorCount > 0 && (
            <span className="statusbar__check" data-severity="error">
              <span className="problems__dot" aria-hidden="true" />
              {errorCount} {errorCount === 1 ? 'Error' : 'Errors'}
            </span>
          )}
          {warningCount > 0 && (
            <span className="statusbar__check" data-severity="warning">
              <span className="problems__dot" aria-hidden="true" />
              {warningCount} {warningCount === 1 ? 'Warning' : 'Warnings'}
            </span>
          )}
        </span>
      )}

      <span className="statusbar__spacer" />

      <button
        className="statusbar__button statusbar__button--ai"
        data-on={aiOpen}
        onClick={onToggleAi}
        aria-pressed={aiOpen}
        title="AI sidebar (⌘K)"
      >
        <span className="aipanel__dot" data-state={aiState} aria-hidden="true" /> AI
      </button>

      {hasModel && (
        <>
      {canSimulate && (
        <button
          className="statusbar__button statusbar__button--wide"
          data-on={simulating}
          onClick={onToggleSimulation}
          aria-pressed={simulating}
          title={simulating ? 'Stop simulation' : 'Simulate net'}
        >
          {simulating ? 'Stop simulation' : 'Start simulation'}
        </button>
      )}

      <button
        className="statusbar__button"
        data-on={gridVisible}
        onClick={onToggleGrid}
        aria-pressed={gridVisible}
        title="Show/hide grid"
      >
        <GridIcon size={13} />
      </button>

      <div className="statusbar__group">
        <button className="statusbar__button" onClick={onZoomOut} title="Zoom out (⌘−)" aria-label="Zoom out">
          <ZoomOutIcon size={13} />
        </button>
        <button
          className="statusbar__button statusbar__zoom"
          onClick={onZoomReset}
          title="Reset to 100 % (⌘0)"
        >
          {Math.round(zoom * 100)} %
        </button>
        <button className="statusbar__button" onClick={onZoomIn} title="Zoom in (⌘+)" aria-label="Zoom in">
          <ZoomInIcon size={13} />
        </button>
      </div>
        </>
      )}
    </footer>
  )
}
