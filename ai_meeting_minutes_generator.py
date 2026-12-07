import os

SYSTEM_MESSAGE = (
    "You produce minutes of meetings from transcripts, with summary, key discussion points, "
    "takeaways and action items with owners, in markdown format without code blocks."
)


class EngineError(Exception):
    def __init__(self, message, status=500):
        super().__init__(message)
        self.status = status


def _cfg():
    return {
        "transcribe_model": os.getenv("TRANSCRIBE_MODEL", "gpt-4o-mini-transcribe"),
        "minutes_model": os.getenv("MINUTES_MODEL", "gpt-4o-mini"),
    }


def status():
    cfg = _cfg()
    ready = bool(os.getenv("OPENAI_API_KEY"))
    return {
        "transcribe": {"backend": "openai", "model": cfg["transcribe_model"], "ready": ready},
        "minutes": {"backend": "openai", "model": cfg["minutes_model"], "ready": ready},
    }


def build_user_prompt(transcript, context):
    about = context or "a meeting"
    return f"""Below is a transcript of {about}.
Please write minutes in markdown without code blocks, using these sections as level-2 headings:
- Summary (include attendees, location and date when they are mentioned; write "Not stated" otherwise)
- Discussion points
- Takeaways
- Action items (each as "**Owner**: task"; use "Unassigned" when no owner is clear)

Start with a level-1 heading that names the meeting.

Transcription:
{transcript}
"""


_openai_client = None


def _openai():
    global _openai_client
    key = os.getenv("OPENAI_API_KEY")
    if not key:
        raise EngineError("OPENAI_API_KEY is not set. Add it to backend/.env and restart the server.", 503)
    if _openai_client is None:
        from openai import OpenAI

        _openai_client = OpenAI(api_key=key)
    return _openai_client


def transcribe(filename, data):
    import shutil

    if not shutil.which("ffmpeg"):
        if len(data) > OPENAI_MAX_BYTES:
            raise EngineError(
                "Files over 25 MB need ffmpeg to be split for OpenAI. Install ffmpeg and restart the server.", 503
            )
        return _openai_transcribe(filename, data)

    parts = [_openai_transcribe(name, chunk) for name, chunk in _split_audio(filename, data)]
    return " ".join(p.strip() for p in parts if p and p.strip())


OPENAI_MAX_BYTES = 25 * 1024 * 1024
CHUNK_SECONDS = 10 * 60  


def _openai_transcribe(filename, data):
    return _openai().audio.transcriptions.create(
        file=(filename, data),
        model=_cfg()["transcribe_model"],
        response_format="text",
    )


def _split_audio(filename, data):
    """Re-encode to 16 kHz mono MP3 (the format speech models use anyway) in fixed-length segments."""
    import subprocess
    import tempfile
    from pathlib import Path

    suffix = "." + filename.rsplit(".", 1)[-1] if "." in filename else ""
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / f"input{suffix}"
        src.write_bytes(data)
        result = subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-i", str(src), "-vn", "-ac", "1", "-ar", "16000",
                "-c:a", "libmp3lame", "-b:a", "32k",
                "-f", "segment", "-segment_time", str(CHUNK_SECONDS),
                str(Path(tmp) / "chunk_%03d.mp3"),
            ],
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            raise EngineError(f"Couldn't read that recording: {result.stderr.strip()[-300:]}", 422)
        chunks = sorted(Path(tmp).glob("chunk_*.mp3"))
        if not chunks:
            raise EngineError("No audio was found in that recording.", 422)
        return [(c.name, c.read_bytes()) for c in chunks]


def minutes_stream(transcript, context):
    cfg = _cfg()
    messages = [
        {"role": "system", "content": SYSTEM_MESSAGE},
        {"role": "user", "content": build_user_prompt(transcript, context)},
    ]

    stream = _openai().chat.completions.create(
        model=cfg["minutes_model"],
        messages=messages,
        max_tokens=2000,
        temperature=0.3,
        stream=True,
    )

    def gen():
        for chunk in stream:
            delta = chunk.choices[0].delta.content if chunk.choices else None
            if delta:
                yield delta

    return gen()


def main():
    import argparse
    from pathlib import Path

    try:
        from dotenv import load_dotenv

        here = Path(__file__).resolve().parent
        load_dotenv(here / ".env")
        load_dotenv(here / "backend" / ".env")
    except ImportError:
        pass

    parser = argparse.ArgumentParser(description="Transcribe a meeting recording and write minutes.")
    parser.add_argument("audio", help="Path to the meeting recording (mp3, m4a, wav, ...)")
    parser.add_argument("--context", default="", help='What the meeting was, e.g. "Denver City Council"')
    parser.add_argument("--transcript-out", help="Also save the transcript to this file")
    parser.add_argument("--out", help="Also save the minutes markdown to this file")
    args = parser.parse_args()

    path = Path(args.audio)
    print(f"Transcribing {path.name}...\n")
    transcript = transcribe(path.name, path.read_bytes())
    print(transcript, "\n\n---\n")
    if args.transcript_out:
        Path(args.transcript_out).write_text(transcript)

    minutes = []
    for chunk in minutes_stream(transcript, args.context):
        print(chunk, end="", flush=True)
        minutes.append(chunk)
    print()
    if args.out:
        Path(args.out).write_text("".join(minutes))


if __name__ == "__main__":
    try:
        main()
    except EngineError as exc:
        raise SystemExit(f"Error: {exc}")
