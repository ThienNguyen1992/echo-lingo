"""pronunciation-svc entrypoint. Phase 2: only GET /health; scoring arrives in feature 008."""

import os

import uvicorn
from fastapi import FastAPI

from pronunciation_svc import __version__
from py_common import create_health_router

DEFAULT_PORT = 8002

app = FastAPI(title="pronunciation-svc", version=__version__)
app.include_router(create_health_router("pronunciation-svc", __version__))


def run() -> None:
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", str(DEFAULT_PORT))))


if __name__ == "__main__":
    run()
