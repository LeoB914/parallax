import { useState } from 'react'
import type { AiActivity, McpStatus } from '../ai/useMcp'

/**
 * AI sidebar.
 *
 * The conversation itself happens in the user's AI program (Claude Code,
 * OpenCode ...). Here they see whether the connection is up, how to set it
 * up and what the AI has done to the model.
 */

function CopyRow({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="aipanel__setup">
      <span className="field__label">{label}</span>
      <code className="aipanel__code">{text}</code>
      <button
        className="button button--small"
        onClick={() => {
          void window.desktop?.clipboardWrite(text).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

const clockTime = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

/** Commands that connect an AI program. Shared by the sidebar and the settings. */
export function AiSetup({ url }: { url: string }) {
  return (
    <>
      <p className="t-caption sheet__hint">Run once in the terminal, then restart the AI program.</p>
      <CopyRow label="Claude Code" text={`claude mcp add --transport http --scope user parallax ${url}`} />
      <CopyRow label="OpenCode" text={`opencode mcp add parallax --global --url ${url}`} />
      <CopyRow label="Other programs (Streamable HTTP)" text={url} />
    </>
  )
}

export function AiPanel({
  status,
  activity,
  connected
}: {
  status: McpStatus | null
  activity: readonly AiActivity[]
  connected: boolean
}) {
  const url = status?.url ?? ''
  const undoKey = window.desktop?.platform === 'darwin' ? '⌘Z' : 'Ctrl+Z'
  return (
    <div className="sidebar__scroll">
      <section className="sidebar__section">
        <h2 className="t-section sidebar__heading">AI</h2>
        <p className="aipanel__status" data-state={status?.state ?? 'starting'}>
          <span className="aipanel__dot" aria-hidden="true" />
          {status?.state === 'running'
            ? status.lastActivity
              ? `Connected · last active ${clockTime(status.lastActivity)}`
              : 'Ready'
            : status?.state === 'error'
              ? status.message
              : 'Starting …'}
        </p>
        <p className="t-caption sheet__hint">
          Talk to the AI in your AI program, e.g. “Create an order process in Parallax”. The
          changes appear here in the window right away; each one can be undone with {undoKey}.
        </p>
      </section>

      {/* Once an AI program has been connected, the instructions are only in the settings. */}
      {!connected && (
        <section className="sidebar__section">
          <h3 className="t-section sidebar__heading">Set up</h3>
          <AiSetup url={url} />
        </section>
      )}

      <section className="sidebar__section sidebar__section--grow">
        <h3 className="t-section sidebar__heading">Activity</h3>
        {activity.length === 0 ? (
          <p className="t-caption sheet__hint">No changes by the AI yet.</p>
        ) : (
          <ul className="aipanel__log">
            {activity.map((a) => (
              <li key={a.id}>
                <span className="t-caption">
                  {clockTime(a.time)} · {a.modelTitle}
                </span>
                <span>{a.summary}</span>
                {a.warnings.length > 0 && (
                  <span className="t-caption" title={a.warnings.join('\n')}>
                    {a.warnings.length} step(s) skipped
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
