import { useRef, useState } from 'react'

const ACCEPT = '.mp3,.mp4,.mpeg,.mpga,.m4a,.wav,.webm,.ogg,.flac,audio/*'

export default function RecordingDrop({ onFile, compact = false }) {
  const inputRef = useRef(null)
  const [over, setOver] = useState(false)

  function take(files) {
    const file = files?.[0]
    if (file) onFile(file)
  }

  if (compact) {
    return (
      <>
        <button type="button" className="link-btn" onClick={() => inputRef.current?.click()}>
          Replace recording
        </button>
        <input ref={inputRef} type="file" accept={ACCEPT} hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      </>
    )
  }

  function openPicker() {
    if (inputRef.current) {
      inputRef.current.value = ''
      inputRef.current.click()
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Choose a meeting recording"
      className={`drop${over ? ' is-over' : ''}`}
      onClick={openPicker}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          openPicker()
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        take(e.dataTransfer.files)
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        hidden
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => take(e.target.files)}
      />
      <svg className="drop-mark" viewBox="0 0 120 40" aria-hidden="true">
        {[6, 14, 22, 30, 18, 10, 26, 34, 16, 8, 20, 28, 12, 24, 6].map((h, i) => (
          <rect key={i} x={i * 8 + 1} y={20 - h / 2} width="4" height={h} rx="2" />
        ))}
      </svg>
      <span className="drop-title">Drop a meeting recording</span>
      <span className="drop-hint">
        or <span className="drop-browse">choose a file</span>. MP3, M4A, WAV, WebM, up to 100 MB.
      </span>
    </div>
  )
}
