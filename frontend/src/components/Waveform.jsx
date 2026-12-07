import { useEffect, useRef, useState } from 'react'
import { formatTime } from '../util'

const BARS = 96
// Decoding a whole recording in the browser costs memory in proportion to its length,
// so big files skip the waveform instead of crashing the tab.
const MAX_DECODE_BYTES = 40 * 1024 * 1024
// A 96-bar outline needs very little detail; 3 kHz is the lowest rate browsers allow.
const DECODE_RATE = 3000

async function computePeaks(file) {
  if (file.size > MAX_DECODE_BYTES) throw new Error('Too large to draw')
  const ctx = new OfflineAudioContext(1, 1, DECODE_RATE)
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer())
  const data = buffer.getChannelData(0)
  const block = Math.floor(data.length / BARS)
  const stride = Math.max(1, Math.floor(block / 400)) 
  const peaks = []
  for (let i = 0; i < BARS; i++) {
    let sum = 0
    let n = 0
    for (let j = i * block; j < (i + 1) * block; j += stride) {
      sum += data[j] * data[j]
      n++
    }
    peaks.push(Math.sqrt(sum / Math.max(1, n)))
  }
  const max = Math.max(...peaks, 1e-6)
  return { peaks: peaks.map((p) => Math.max(0.06, p / max)), duration: buffer.duration }
}

export default function Waveform({ file, url, scanning }) {
  const audioRef = useRef(null)
  const [peaks, setPeaks] = useState(null)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    let cancelled = false
    setPeaks(null)
    setTime(0)
    setPlaying(false)
    computePeaks(file)
      .then((r) => {
        if (cancelled) return
        setPeaks(r.peaks)
        setDuration(r.duration)
      })
      .catch(() => {
        if (!cancelled) setPeaks(Array(BARS).fill(0.08))
      })
    return () => {
      cancelled = true
    }
  }, [file])

  const progress = duration ? time / duration : 0

  function seekTo(fraction) {
    const audio = audioRef.current
    if (!audio || !duration) return
    audio.currentTime = Math.min(duration, Math.max(0, fraction * duration))
    setTime(audio.currentTime)
  }

  function onPointer(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    seekTo((e.clientX - rect.left) / rect.width)
  }

  function onKey(e) {
    const step = e.shiftKey ? 30 : 5
    if (e.key === 'ArrowRight') seekTo((time + step) / duration)
    else if (e.key === 'ArrowLeft') seekTo((time - step) / duration)
    else if (e.key === 'Home') seekTo(0)
    else if (e.key === 'End') seekTo(1)
    else if (e.key === ' ' || e.key === 'Enter') toggle()
    else return
    e.preventDefault()
  }

  function toggle() {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) audio.play()
    else audio.pause()
  }

  return (
    <div className={`wave${scanning ? ' is-scanning' : ''}`}>
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration)
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <div
        className="wave-track"
        role="slider"
        tabIndex={0}
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
        onPointerDown={onPointer}
        onKeyDown={onKey}
      >
        <svg viewBox={`0 0 ${BARS * 4} 100`} preserveAspectRatio="none" aria-hidden="true">
          {(peaks || Array(BARS).fill(0.04)).map((p, i) => {
            const h = Math.max(2, p * 92)
            return (
              <rect
                key={i}
                x={i * 4 + 0.6}
                y={50 - h / 2}
                width={2.8}
                height={h}
                rx={1.4}
                className={i / BARS < progress ? 'bar is-played' : 'bar'}
              />
            )
          })}
        </svg>
        {scanning && <span className="wave-scan" aria-hidden="true" />}
      </div>
      <div className="wave-controls">
        <button type="button" className="play" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? (
            <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="2.5" width="3" height="11" rx="1" /><rect x="9.5" y="2.5" width="3" height="11" rx="1" /></svg>
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.8v10.4a.8.8 0 0 0 1.2.7l8.3-5.2a.8.8 0 0 0 0-1.4L5.7 2.1a.8.8 0 0 0-1.2.7z" /></svg>
          )}
        </button>
        <span className="wave-time">
          {formatTime(time)} <span className="muted">/ {formatTime(duration)}</span>
        </span>
      </div>
    </div>
  )
}
