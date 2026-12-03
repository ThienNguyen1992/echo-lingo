"""speech-svc entrypoint. Only GET /health so far; STT/TTS arrive in feature 004."""

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI

from py_common import create_health_router
from speech_svc import __version__
from speech_svc.health import WarmUp

DEFAULT_PORT = 8001


def create_app(warm_up: WarmUp | None = None) -> FastAPI:
    warm_up = warm_up or WarmUp()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        # Feature 004: load the speech models here (into MODEL_CACHE_DIR), then mark ready.
        warm_up.mark_ready()
        yield

    app = FastAPI(title="speech-svc", version=__version__, lifespan=lifespan)
    app.include_router(
        create_health_router(
            "speech-svc", __version__, [warm_up.models_check()], lambda: warm_up.ready
        )
    )
    return app


app = create_app()


def run() -> None:
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", str(DEFAULT_PORT))))


if __name__ == "__main__":
    run()
