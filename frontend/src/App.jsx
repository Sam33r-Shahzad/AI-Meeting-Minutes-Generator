import { useEffect, useRef, useState } from 'react'
import { getHealth, streamMinutes, transcribeAudio } from './api'
import MinutesSheet from './components/MinutesSheet'
import RecordingDrop from './components/RecordingDrop'
import Waveform from './components/Waveform'
import { download, formatBytes, formatTime, slugify } from './util'

function useElapsed(running) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!running) return
    setSeconds(0)
    const start = Date.now()
    const id = setInterval(() => setSeconds((Date.now() - start) / 1000), 500)
    return () => clearInterval(id)
  }, [running])
  return seconds
}

function EngineStatus({ health, error }) {
  if (error) return <p className="engine engine-off">Backend offline</p>
  if (!health) return <p className="engine">Connecting…</p>
  const ready = health.transcribe.ready && health.minutes.ready
  return (
    <p className={`engine${ready ? ' engine-on' : ' engine-off'}`} title={`Transcription: ${health.transcribe.model}\nMinutes: ${health.minutes.model}`}>
      {ready ? `${health.transcribe.model} and ${health.minutes.model}` : 'API key missing'}
    </p>
  )
}

export default function App() {
  const [health, setHealth] = useState(null)
  const [healthError, setHealthError] = useState(null)

  const [file, setFile] = useState(null)
  const [audioUrl, setAudioUrl] = useState(null)
  const [context, setContext] = useState('')

  const [transcript, setTranscript] = useState('')
  const [tStatus, setTStatus] = useState('idle')
  const [tError, setTError] = useState(null)

  const [minutes, setMinutes] = useState('')
  const [mStatus, setMStatus] = useState('idle')
  const [mError, setMError] = useState(null)

  const tAbort = useRef(null)
  const mAbort = useRef(null)
  const elapsed = useElapsed(tStatus === 'working')

  useEffect(() => {
    getHealth().then(setHealth).catch((e) => setHealthError(e.message))
  }, [])

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setAudioUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function chooseFile(f) {
    tAbort.current?.abort()
    setFile(f)
    setTError(f.size > 100 * 1024 * 1024 ? `This file is ${formatBytes(f.size)}. The limit is 100 MB, so compress or split it first.` : null)
    setTStatus('idle')
  }

  async function transcribe() {
    if (!file) return
    const ctrl = new AbortController()
    tAbort.current = ctrl
    setTStatus('working')
    setTError(null)
    try {
      const text = await transcribeAudio(file, ctrl.signal)
      setTranscript(text)
      setTStatus('done')
    } catch (e) {
      if (e.name === 'AbortError') return setTStatus('idle')
      setTError(e.message)
      setTStatus('error')
    }
  }

  async function writeMinutes() {
    if (!transcript.trim()) return
    const ctrl = new AbortController()
    mAbort.current = ctrl
    setMinutes('')
    setMError(null)
    setMStatus('working')
    try {
      await streamMinutes({ transcript, context }, (chunk) => setMinutes((m) => m + chunk), ctrl.signal)
      setMStatus('done')
    } catch (e) {
      if (e.name === 'AbortError') return setMStatus('done')
      setMError(e.message)
      setMStatus('error')
    }
  }

  const transcribing = tStatus === 'working'
  const wordCount = transcript.trim() ? transcript.trim().split(/\s+/).length : 0

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="brand">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="7" />
            <g>
              <rect x="6" y="13" width="3" height="6" rx="1.5" />
              <rect x="11" y="8" width="3" height="16" rx="1.5" />
              <rect x="16" y="11" width="3" height="10" rx="1.5" />
              <rect x="21" y="14" width="3" height="4" rx="1.5" />
            </g>
          </svg>
          Minutes
        </h1>
        <EngineStatus health={health} error={healthError} />
      </header>

      {(healthError || (health && !(health.transcribe.ready && health.minutes.ready))) && (
        <p className="banner" role="status">
          {healthError
            ? 'The Flask backend is not responding. Start it with "python app.py" in the backend folder, then reload.'
            : 'OPENAI_API_KEY is not set. Add it to backend/.env and restart the backend.'}
        </p>
      )}

      <main className="desk">
        <aside className="rail">
          <section className="step" aria-labelledby="rec-heading">
            <h2 id="rec-heading" className="step-title">
              <span className="step-num">1</span> Recording
            </h2>

            {file ? (
              <>
                <Waveform file={file} url={audioUrl} scanning={transcribing} />
                <div className="file-meta">
                  <span className="file-name" title={file.name}>{file.name}</span>
                  <span className="muted">{formatBytes(file.size)}</span>
                  {!transcribing && <RecordingDrop compact onFile={chooseFile} />}
                </div>
              </>
            ) : (
              <RecordingDrop onFile={chooseFile} />
            )}

            <label className="field">
              <span className="field-label">What was the meeting?</span>
              <input
                type="text"
                value={context}
                onChange={(e) => setContext(e.target.value)}
                placeholder="Denver City Council, regular session"
              />
              <span className="field-hint">Optional. Helps the minutes name the meeting correctly.</span>
            </label>

            {tError && (
              <p className="notice notice-error" role="alert">
                {tError}
              </p>
            )}

            {file &&
              (transcribing ? (
                <div className="working">
                  <span>Transcribing… {formatTime(elapsed)}</span>
                  <button type="button" className="link-btn" onClick={() => tAbort.current?.abort()}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" className="btn btn-primary btn-block" onClick={transcribe}>
                  {tStatus === 'done' ? 'Transcribe again' : 'Transcribe recording'}
                </button>
              ))}
          </section>

          <section className="step step-transcript" aria-labelledby="tr-heading">
            <div className="step-head">
              <h2 id="tr-heading" className="step-title">
                <span className="step-num">2</span> Transcript
              </h2>
              {wordCount > 0 && (
                <span className="muted">{wordCount.toLocaleString()} words</span>
              )}
            </div>
            <textarea
              className="transcript"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Transcribe a recording, or paste a transcript here."
              aria-label="Transcript"
              spellCheck={false}
            />
            {wordCount > 0 && (
              <div className="step-foot">
                <span className="field-hint">Fix names or misheard words before writing minutes.</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => download(`${slugify(context || file?.name)}-transcript.txt`, transcript)}
                >
                  Download .txt
                </button>
              </div>
            )}
          </section>
        </aside>

        <MinutesSheet
          minutes={minutes}
          status={mStatus}
          error={mError}
          context={context}
          canWrite={wordCount > 0 && mStatus !== 'working'}
          onWrite={writeMinutes}
          onStop={() => mAbort.current?.abort()}
        />
      </main>
    </div>
  )
}
