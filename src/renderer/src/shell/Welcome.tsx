import iconUrl from '../assets/icon.svg'
import { packFor } from '../language/registry'
import type { Attrs } from '../model/types'
import { LANGUAGES, type LanguageId } from '../state/languages'

export function Welcome({
  onOpen
}: {
  onOpen: (language: LanguageId, attrs?: Attrs, title?: string) => void
}) {
  return (
    <div className="welcome">
      <div className="welcome__inner">
        <img className="welcome__mark" src={iconUrl} alt="" width={72} height={72} />
        <h1 className="t-title welcome__title">Parallax</h1>
        <p className="welcome__subtitle">
          Model processes in BPMN 2.0 — by hand or together with an AI, live in the window.
        </p>

        <div className="welcome__grid">
          {LANGUAGES.map((language) => {
            const ready = language.status === 'building'
            // Languages with several diagram types -- so far only UML -- let you choose
            // the type right here instead of having to look for it in the model
            // properties afterwards.
            const variants = ready ? (packFor(language.id).documentVariants ?? []) : []
            return (
              <div key={language.id} className="welcome__card" data-ready={ready}>
                <button
                  className="welcome__card-main"
                  disabled={!ready}
                  onClick={() => onOpen(language.id)}
                >
                  <span className="welcome__card-head">
                    <span className="welcome__card-dot" style={{ background: language.hue }} />
                    <span className="welcome__card-name">{language.name}</span>
                    {(!ready || language.preview) && (
                      <span className="badge">{ready ? 'In progress' : 'Planned'}</span>
                    )}
                  </span>
                  <p className="welcome__card-text">{language.description}</p>
                </button>

                {variants.length > 0 && (
                  <div className="welcome__variants">
                    {variants.map((variant) => (
                      <button
                        key={variant.key}
                        className="welcome__variant"
                        title={`New diagram: ${variant.label}`}
                        onClick={() => onOpen(language.id, variant.attrs, variant.label)}
                      >
                        {variant.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <p className="t-caption welcome__footnote">
          New model <kbd>⌘N</kbd> · Close tab <kbd>⌘W</kbd> · Switch tab <kbd>⌘1</kbd>–<kbd>⌘9</kbd>
        </p>
      </div>
    </div>
  )
}
