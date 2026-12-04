"""speech-svc entrypoint. Only GET /health so far; STT/TTS arrive in feature 004.

Start with `speech-svc` (validates settings, then serves) or, for reload in development,
`uvicorn speech_svc.main:create_app --factory --reload`.
"""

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
from py_common.settings import load_settings
from speech_svc import __version__
from speech_svc.health import WarmUp
from speech_svc.settings import SpeechSettings

SERVICE = "speech-svc"


def create_app(settings: SpeechSettings | None = None, warm_up: WarmUp | None = None) -> FastAPI:
    settings = settings or load_settings(SpeechSettings, SERVICE)
    warm_up = warm_up or WarmUp()
    configure_logging(SERVICE, settings.LOG_LEVEL)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        # Feature 004: load the speech models into settings.MODEL_CACHE_DIR, then mark ready.
        warm_up.mark_ready()
        yield

    app = FastAPI(title=SERVICE, version=__version__, lifespan=lifespan)
    install_correlation(app)
    install_error_handlers(app)
    app.include_router(
        create_health_router(SERVICE, __version__, [warm_up.models_check()], lambda: warm_up.ready)
    )
    return app


def run() -> None:
    settings = load_settings(SpeechSettings, SERVICE)
    # log_config=None: uvicorn logs go through the JSON formatter; requests are logged by
    # the correlation middleware (with the request id), so uvicorn's access log is off.
    uvicorn.run(
        create_app(settings),
        host="0.0.0.0",
        port=settings.PORT,
        log_config=None,
        access_log=False,
    )


if __name__ == "__main__":
    run()
