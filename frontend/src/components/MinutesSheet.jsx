import { useLayoutEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { download, slugify } from '../util'

const OUTLINE = ['Summary', 'Discussion points', 'Takeaways', 'Action items']

function markActionItems(root) {
  let inActions = false
  for (const el of root.children) {
    if (/^H[1-3]$/.test(el.tagName)) {
      inActions = /action/i.test(el.textContent)
      el.classList.toggle('is-action-heading', inActions)
      continue
    }
    el.classList.toggle('is-action', inActions)
  }
}

export default function MinutesSheet({ minutes, status, error, context, canWrite, onWrite, onStop }) {
  const bodyRef = useRef(null)
  const [copied, setCopied] = useState(false)
  const writing = status === 'working'

  useLayoutEffect(() => {
    if (bodyRef.current) markActionItems(bodyRef.current)
  }, [minutes])

  async function copy() {
    await navigator.clipboard.writeText(minutes)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const hasMinutes = minutes.trim().length > 0

  return (
    <section className="sheet-wrap" aria-labelledby="minutes-heading">
      <div className="sheet-bar">
        <h2 id="minutes-heading" className="step-title">
          <span className="step-num">3</span> Minutes
        </h2>
        <div className="sheet-actions">
          {writing ? (
            <button type="button" className="btn btn-quiet" onClick={onStop}>
              Stop writing
            </button>
          ) : (
            hasMinutes && (
              <>
                <button type="button" className="btn btn-quiet" onClick={copy}>
                  {copied ? 'Copied' : 'Copy markdown'}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => download(`${slugify(context, 'minutes')}-minutes.md`, minutes, 'text/markdown')}
                >
                  Download .md
                </button>
                <button type="button" className="btn btn-quiet" onClick={onWrite} disabled={!canWrite}>
                  Rewrite
                </button>
              </>
            )
          )}
        </div>
      </div>

      <article className={`sheet${writing ? ' is-writing' : ''}`} aria-live="polite" aria-busy={writing}>
        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}

        {hasMinutes ? (
          <div ref={bodyRef} className={`minutes${writing ? ' is-writing' : ''}`}>
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{minutes}</ReactMarkdown>
          </div>
        ) : writing ? (
          <p className="sheet-empty-lead">Reading the transcript…</p>
        ) : (
          <div className="sheet-empty">
            <p className="sheet-empty-lead">
              {canWrite
                ? 'The transcript is ready. Write the minutes when you are.'
                : 'Your minutes will be written here once there is a transcript.'}
            </p>
            <ol className="outline" aria-label="Sections the minutes will include">
              {OUTLINE.map((s) => (
                <li key={s}>
                  <span className="outline-name">{s}</span>
                  <span className="outline-lines" aria-hidden="true">
                    <i />
                    <i />
                    {s !== 'Takeaways' && <i />}
                  </span>
                </li>
              ))}
            </ol>
            {canWrite && (
              <button type="button" className="btn btn-primary" onClick={onWrite}>
                Write minutes
              </button>
            )}
          </div>
        )}
      </article>
    </section>
  )
}
