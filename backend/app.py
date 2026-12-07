import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, Response, jsonify, request, stream_with_context
from flask_cors import CORS

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import ai_meeting_minutes_generator as engines

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")
load_dotenv(ROOT.parent / ".env")

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "100"))
ALLOWED_EXT = {"mp3", "mp4", "mpeg", "mpga", "m4a", "wav", "webm", "ogg", "flac"}

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024
CORS(app, resources={r"/api/*": {"origins": os.getenv("CORS_ORIGINS", "*")}})


def error(message, status=400):
    return jsonify({"error": message}), status


@app.errorhandler(413)
def too_large(_):
    return error(f"That file is over {MAX_UPLOAD_MB} MB. Trim or compress the recording and try again.", 413)


@app.get("/api/health")
def health():
    return jsonify(engines.status())


@app.post("/api/transcribe")
def transcribe():
    file = request.files.get("audio")
    if file is None or not file.filename:
        return error("Attach an audio file in the 'audio' field.")
    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else ""
    if ext not in ALLOWED_EXT:
        return error(f"'.{ext}' files aren't supported. Use one of: {', '.join(sorted(ALLOWED_EXT))}.")

    try:
        text = engines.transcribe(file.filename, file.read())
    except engines.EngineError as exc:
        return error(str(exc), exc.status)
    except Exception as exc:
        app.logger.exception("Transcription failed")
        return error(f"Transcription failed: {exc}", 502)

    text = (text or "").strip()
    if not text:
        return error("No speech was found in that recording.", 422)
    return jsonify({"transcript": text})


@app.post("/api/minutes")
def minutes():
    data = request.get_json(silent=True) or {}
    transcript = (data.get("transcript") or "").strip()
    context = (data.get("context") or "").strip()
    if not transcript:
        return error("Add a transcript before writing minutes.")

    try:
        chunks = engines.minutes_stream(transcript, context)
        first = next(chunks, "")
    except engines.EngineError as exc:
        return error(str(exc), exc.status)
    except Exception as exc:
        app.logger.exception("Minutes generation failed")
        return error(f"Writing minutes failed: {exc}", 502)

    def generate():
        yield first
        try:
            yield from chunks
        except Exception as exc:
            app.logger.exception("Stream interrupted")
            yield f"\n\n> Generation stopped early: {exc}"

    return Response(
        stream_with_context(generate()),
        mimetype="text/plain; charset=utf-8",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache"},
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "5050")), debug=True, threaded=True)
