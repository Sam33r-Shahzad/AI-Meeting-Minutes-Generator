# AI Meeting Minutes Generator

An end-to-end AI product that transcribes meeting audio and turns it into structured, professional meeting minutes using the OpenAI API.

---

## Features

* **Audio Transcription:** Uses OpenAI `gpt-4o-mini-transcribe`. Recordings up to 100 MB are supported: they are re-encoded with ffmpeg and transcribed in 10-minute chunks.
* **Minutes Generation:** Uses OpenAI `gpt-4o-mini` to write the minutes.
* **Structured Output:** Extracts summaries, attendee lists, core discussion points, takeaways, and action items with owners in standard Markdown.
* **Live Streaming:** Minutes stream into the app word by word as they are generated.

---

## Tech Stack & Tools

* **Language:** Python, JavaScript
* **Speech-to-Text:** OpenAI API (`gpt-4o-mini-transcribe`)
* **Minutes:** OpenAI API (`gpt-4o-mini`)
* **Backend:** Flask
* **Frontend:** React (Vite)
* **Audio processing:** ffmpeg

---

## Setup & Environment Variables

Set the following in `backend/.env`:

```text
OPENAI_API_KEY="your_openai_api_key_here"
```

Recordings over 25 MB also need [ffmpeg](https://ffmpeg.org) installed (`brew install ffmpeg` on macOS).

---

## Web app (React + Flask)

```
ai_meeting_minutes_generator.py   Core engine: transcription + minutes (used by the app)
backend/                          Flask API (app.py imports the engine above)
frontend/                         React app (Vite)
```

The generator also runs on its own from the command line:

```bash
python ai_meeting_minutes_generator.py meeting.mp3 --context "Denver City Council" --out minutes.md
```

**1. Backend** (Python 3.10+)

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # then add your OPENAI_API_KEY
python app.py                 # http://127.0.0.1:5050
```

**2. Frontend** (Node 20+)

```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173, proxies /api to Flask
```

Drop in a recording, transcribe it, correct the transcript if needed, then write the minutes. Minutes stream in as they're generated and can be copied or downloaded as Markdown.

### API

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/health` | | Which engines and models are configured |
| POST | `/api/transcribe` | multipart `audio` file | `{"transcript": "..."}` |
| POST | `/api/minutes` | JSON `{"transcript", "context"}` | Streamed Markdown (`text/plain`) |

### Models

Transcription uses `gpt-4o-mini-transcribe` and minutes use `gpt-4o-mini`. No GPU is needed. To use different OpenAI models, set `TRANSCRIBE_MODEL` and `MINUTES_MODEL` in `backend/.env`.
