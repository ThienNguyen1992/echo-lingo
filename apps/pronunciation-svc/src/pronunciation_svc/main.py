"""pronunciation-svc entrypoint. Only GET /health so far; scoring arrives in feature 008.

Start with `pronunciation-svc` (validates settings, then serves) or, for reload in development,
`uvicorn pronunciation_svc.main:create_app --factory --reload`.
"""

import uvicorn
from fastapi import FastAPI

from pronunciation_svc import __version__
from pronunciation_svc.health import Probe, rabbitmq_check, rabbitmq_probe
from pronunciation_svc.settings import PronunciationSettings
from py_common import (
    configure_logging,
    create_health_router,
    install_correlation,
    install_error_handlers,
)
from py_common.settings import load_settings

SERVICE = "pronunciation-svc"


def create_app(
    settings: PronunciationSettings | None = None, probe: Probe | None = None
) -> FastAPI:
    settings = settings or load_settings(PronunciationSettings, SERVICE)
    configure_logging(SERVICE, settings.LOG_LEVEL)
    app = FastAPI(title=SERVICE, version=__version__)
    install_correlation(app)
    install_error_handlers(app)
    check = rabbitmq_check(probe or rabbitmq_probe(str(settings.RABBITMQ_URL)))
    app.include_router(create_health_router(SERVICE, __version__, [check]))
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
