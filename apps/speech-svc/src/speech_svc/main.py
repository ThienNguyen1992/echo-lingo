"""speech-svc entrypoint. Phase 2: only GET /health; STT/TTS arrive in feature 004."""

import os

import uvicorn
from fastapi import FastAPI

from py_common import create_health_router
from speech_svc import __version__

DEFAULT_PORT = 8001

app = FastAPI(title="speech-svc", version=__version__)
app.include_router(create_health_router("speech-svc", __version__))


def run() -> None:
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", str(DEFAULT_PORT))))


if __name__ == "__main__":
    run()
