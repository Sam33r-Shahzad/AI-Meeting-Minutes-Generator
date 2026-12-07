async function readError(res) {
  const data = await res.json().catch(() => null)
  if (data?.error) return data.error
  if (res.status === 502 || res.status === 504) {
    return 'The server could not be reached. Check that the Flask backend is running on port 5050.'
  }
  return `The server answered with status ${res.status}.`
}

export async function getHealth() {
  const res = await fetch('/api/health')
  if (!res.ok) throw new Error(await readError(res))
  return res.json()
}

export async function transcribeAudio(file, signal) {
  const body = new FormData()
  body.append('audio', file)
  let res
  try {
    res = await fetch('/api/transcribe', { method: 'POST', body, signal })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new Error('The server could not be reached. Check that the Flask backend is running.')
  }
  if (!res.ok) throw new Error(await readError(res))
  const data = await res.json()
  return data.transcript
}

export async function streamMinutes({ transcript, context }, onChunk, signal) {
  let res
  try {
    res = await fetch('/api/minutes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript, context }),
      signal,
    })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new Error('The server could not be reached. Check that the Flask backend is running.')
  }
  if (!res.ok) throw new Error(await readError(res))

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    onChunk(decoder.decode(value, { stream: true }))
  }
  const tail = decoder.decode()
  if (tail) onChunk(tail)
}
