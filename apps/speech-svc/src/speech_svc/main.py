"""speech-svc entrypoint. Only GET /health so far; STT/TTS arrive in feature 004."""

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI

from py_common import (
    configure_logging,
    create_health_router,
    install_correlation,
    install_error_handlers,
)
from speech_svc import __version__
from speech_svc.health import WarmUp

SERVICE = "speech-svc"
DEFAULT_PORT = 8001


def create_app(warm_up: WarmUp | None = None) -> FastAPI:
    warm_up = warm_up or WarmUp()
    configure_logging(SERVICE, os.getenv("LOG_LEVEL", "info"))

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        # Feature 004: load the speech models here (into MODEL_CACHE_DIR), then mark ready.
        warm_up.mark_ready()
        yield

    app = FastAPI(title=SERVICE, version=__version__, lifespan=lifespan)
    install_correlation(app)
    install_error_handlers(app)
    app.include_router(
        create_health_router(SERVICE, __version__, [warm_up.models_check()], lambda: warm_up.ready)
    )
    return app


app = create_app()


def run() -> None:
    port = int(os.getenv("PORT", str(DEFAULT_PORT)))
    # log_config=None: uvicorn logs go through the JSON formatter; requests are logged by
    # the correlation middleware (with the request id), so uvicorn's access log is off.
    uvicorn.run(app, host="0.0.0.0", port=port, log_config=None, access_log=False)


if __name__ == "__main__":
    run()
