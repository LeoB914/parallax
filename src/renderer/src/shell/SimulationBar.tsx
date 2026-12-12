/**
 * Simulation toolbar.
 *
 * Floats above the canvas instead of sitting in a sidebar: a simulation is a
 * state the whole window is in, and that should be visible without taking
 * one's eyes off the model.
 */
export function SimulationBar({
  summary,
  deadlocked,
  onStep,
  onReset,
  onStop
}: {
  summary: string
  deadlocked: boolean
  onStep: () => void
  onReset: () => void
  onStop: () => void
}) {
  return (
    <div className="simbar" role="toolbar" aria-label="Flow">
      <span className="simbar__dot" data-deadlocked={deadlocked} aria-hidden="true" />
      <span className="simbar__text">{summary}</span>

      <button
        className="simbar__button"
        onClick={onStep}
        disabled={deadlocked}
        title={deadlocked ? 'Nothing enabled any more' : 'Fire an enabled transition'}
      >
        Step
      </button>
      <button className="simbar__button" onClick={onReset} title="Back to the initial marking">
        Reset
      </button>
      <button className="simbar__button simbar__button--quiet" onClick={onStop} title="Stop simulation (Esc)">
        Terminate
      </button>
    </div>
  )
}
