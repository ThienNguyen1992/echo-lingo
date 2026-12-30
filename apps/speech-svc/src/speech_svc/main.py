"""speech-svc entrypoint: GET /health, POST /stt, POST /tts, GET /voices (feature 004),
POST /embeddings (feature 016).

Start with `speech-svc` (validates settings, then serves) or, for reload in development,
`uvicorn speech_svc.main:create_app --factory --reload`.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from starlette.concurrency import run_in_threadpool

from py_common import (
    configure_logging,
    create_health_router,
    install_correlation,
    install_error_handlers,
    run_at_full_speed,
)
from py_common.settings import load_settings
from speech_svc import __version__
from speech_svc.embed.engine import EmbeddingEngine
from speech_svc.embed.factory import create_embedding_engine
from speech_svc.errors import install_speech_error_handlers
from speech_svc.health import WarmUp
from speech_svc.routes import embeddings as embeddings_routes
from speech_svc.routes import stt as stt_routes
from speech_svc.routes import tts as tts_routes
from speech_svc.routes import voices as voices_routes
from speech_svc.services import Services
from speech_svc.settings import SpeechSettings
from speech_svc.stt.engine import SttEngine
from speech_svc.stt.factory import create_stt_engine
from speech_svc.tts.cache import CachingTts
from speech_svc.tts.engine import TtsEngine
from speech_svc.tts.factory import create_tts_engine

SERVICE = "speech-svc"

logger = logging.getLogger(__name__)


def _load_embedder(engine: EmbeddingEngine) -> EmbeddingEngine | None:
    """The text model must never take speech down: without it only /embeddings answers 503."""
    try:
        engine.warm_up()
    except Exception:
        logger.exception("the text model could not be loaded; /embeddings answers 503")
        return None
    return engine


def create_app(
    settings: SpeechSettings | None = None,
    warm_up: WarmUp | None = None,
    *,
    stt: SttEngine | None = None,
    tts: TtsEngine | None = None,
    embedder: EmbeddingEngine | None = None,
) -> FastAPI:
    """`stt` / `tts` / `embedder` replace the engines chosen by the settings (tests)."""
    settings = settings or load_settings(SpeechSettings, SERVICE)
    warm_up = warm_up or WarmUp()
    configure_logging(SERVICE, settings.LOG_LEVEL)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        run_at_full_speed()
        # Load the models once (Singleton) into settings.MODEL_CACHE_DIR and warm them up; the
        # service answers only when they are ready, so no request pays for the load.
        stt_engine = stt or create_stt_engine(settings)
        tts_engine = tts or create_tts_engine(settings)
        await run_in_threadpool(stt_engine.warm_up)
        await run_in_threadpool(tts_engine.warm_up)
        text_engine = await run_in_threadpool(
            _load_embedder, embedder or create_embedding_engine(settings)
        )
        app.state.services = Services(
            settings=settings,
            warm_up=warm_up,
            stt=stt_engine,
            tts=CachingTts(tts_engine, settings.TTS_CACHE_ENTRIES, settings.TTS_TIMEOUT_SEC),
            embedder=text_engine,
        )
        warm_up.mark_ready()
        yield

    app = FastAPI(title=SERVICE, version=__version__, lifespan=lifespan)
    install_correlation(app)
    install_error_handlers(app)
    install_speech_error_handlers(app)
    app.include_router(stt_routes.router)
    app.include_router(tts_routes.router)
    app.include_router(voices_routes.router)
    app.include_router(embeddings_routes.router)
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
