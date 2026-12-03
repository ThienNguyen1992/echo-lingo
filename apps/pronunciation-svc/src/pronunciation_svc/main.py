"""pronunciation-svc entrypoint. Only GET /health so far; scoring arrives in feature 008."""

import os

import uvicorn
from fastapi import FastAPI

from pronunciation_svc import __version__
from pronunciation_svc.health import Probe, rabbitmq_check
from py_common import (
    configure_logging,
    create_health_router,
    install_correlation,
    install_error_handlers,
)

SERVICE = "pronunciation-svc"
DEFAULT_PORT = 8002


def create_app(rabbitmq_probe: Probe | None = None) -> FastAPI:
    configure_logging(SERVICE, os.getenv("LOG_LEVEL", "info"))
    app = FastAPI(title=SERVICE, version=__version__)
    install_correlation(app)
    install_error_handlers(app)
    app.include_router(create_health_router(SERVICE, __version__, [rabbitmq_check(rabbitmq_probe)]))
    return app


app = create_app()


def run() -> None:
    port = int(os.getenv("PORT", str(DEFAULT_PORT)))
    uvicorn.run(app, host="0.0.0.0", port=port, log_config=None, access_log=False)


if __name__ == "__main__":
    run()
