"""pronunciation-svc entrypoint. Only GET /health so far; scoring arrives in feature 008."""

import os

import uvicorn
from fastapi import FastAPI

from pronunciation_svc import __version__
from pronunciation_svc.health import Probe, rabbitmq_check
from py_common import create_health_router

DEFAULT_PORT = 8002


def create_app(rabbitmq_probe: Probe | None = None) -> FastAPI:
    app = FastAPI(title="pronunciation-svc", version=__version__)
    app.include_router(
        create_health_router("pronunciation-svc", __version__, [rabbitmq_check(rabbitmq_probe)])
    )
    return app


app = create_app()


def run() -> None:
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", str(DEFAULT_PORT))))


if __name__ == "__main__":
    run()
