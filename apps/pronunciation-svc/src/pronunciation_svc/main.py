"""pronunciation-svc entrypoint: GET /health, GET /practice/*, POST /assess (feature 008).

Start with `pronunciation-svc` (validates settings, then serves) or, for reload in development,
`uvicorn pronunciation_svc.main:create_app --factory --reload`.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from starlette.concurrency import run_in_threadpool

from pronunciation_svc import __version__
from pronunciation_svc.assessment.assessor import PronunciationAssessor
from pronunciation_svc.assessment.factory import create_assessor
from pronunciation_svc.assessment.limits import ConcurrencyLimitedAssessor
from pronunciation_svc.errors import install_pronunciation_error_handlers
from pronunciation_svc.health import Probe, rabbitmq_check, rabbitmq_probe
from pronunciation_svc.hints.engine import HintEngine
from pronunciation_svc.hints.registry import default_rules
from pronunciation_svc.practice.content import load_content
from pronunciation_svc.reference.port import ReferenceAudio
from pronunciation_svc.reporting.port import AttemptReporter
from pronunciation_svc.routes import assess as assess_routes
from pronunciation_svc.routes import practice as practice_routes
from pronunciation_svc.services import Services
from pronunciation_svc.settings import PronunciationSettings
from py_common import (
    WarmUp,
    configure_logging,
    create_health_router,
    get_logger,
    install_correlation,
    install_error_handlers,
)
from py_common.settings import load_settings

SERVICE = "pronunciation-svc"


def create_app(
    settings: PronunciationSettings | None = None,
    warm_up: WarmUp | None = None,
    *,
    assessor: PronunciationAssessor | None = None,
    reference: ReferenceAudio | None = None,
    reporter: AttemptReporter | None = None,
    probe: Probe | None = None,
) -> FastAPI:
    """`assessor`, `reference` and `reporter` replace what the settings choose (tests)."""
    settings = settings or load_settings(PronunciationSettings, SERVICE)
    warm_up = warm_up or WarmUp()
    configure_logging(SERVICE, settings.LOG_LEVEL)
    log = get_logger(SERVICE)
    content = load_content()  # a malformed content file stops start-up here

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # Load the engine once (Singleton) and warm it up; the service answers only when it is
        # ready, so no learner pays for the load. If it cannot be loaded the service stays
        # `starting` and /assess answers 503: there is never a made-up score (spec FR-024).
        try:
            engine = assessor or create_assessor(settings)
            await run_in_threadpool(engine.warm_up)
        except Exception:  # noqa: BLE001 - reported in the logs, health stays `starting`
            log.error("the scoring engine could not be loaded", exc_info=True)
        else:
            app.state.services = Services(
                settings=settings,
                warm_up=warm_up,
                content=content,
                assessor=ConcurrencyLimitedAssessor(
                    engine,
                    concurrency=settings.ASSESS_CONCURRENCY,
                    queue_max=settings.ASSESS_QUEUE_MAX,
                    timeout_sec=settings.ASSESS_TIMEOUT_SEC,
                ),
                hints=HintEngine(default_rules(), {c.id: c.nameVi for c in content.categories}),
                reference=reference,
                reporter=reporter,
            )
            warm_up.mark_ready()
        yield

    app = FastAPI(title=SERVICE, version=__version__, lifespan=lifespan)
    install_correlation(app)
    install_error_handlers(app)
    install_pronunciation_error_handlers(app)
    app.include_router(assess_routes.router)
    app.include_router(practice_routes.router)
    checks = [
        rabbitmq_check(probe or rabbitmq_probe(str(settings.RABBITMQ_URL))),
        warm_up.models_check(),
    ]
    app.include_router(create_health_router(SERVICE, __version__, checks, lambda: warm_up.ready))
    return app


def run() -> None:
    settings = load_settings(PronunciationSettings, SERVICE)
    uvicorn.run(
        create_app(settings),
        host="0.0.0.0",
        port=settings.PORT,
        log_config=None,
        access_log=False,
    )


if __name__ == "__main__":
    run()
