"""The engines and limits the routes use, built once at startup and kept on `app.state`."""

import asyncio
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from fastapi import Request
from starlette.concurrency import run_in_threadpool

from speech_svc.embed.engine import EmbeddingEngine
from speech_svc.errors import not_ready, timed_out
from speech_svc.health import WarmUp
from speech_svc.settings import SpeechSettings
from speech_svc.stt.engine import SttEngine
from speech_svc.tts.cache import CachingTts


@dataclass
class Services:
    settings: SpeechSettings
    warm_up: WarmUp
    stt: SttEngine
    tts: CachingTts
    # None when the text model could not be loaded: speech goes on without it (feature 016).
    embedder: EmbeddingEngine | None

    def speed_rate(self, speed: str) -> float:
        return self.settings.TTS_SLOW_SPEED if speed == "slow" else self.settings.TTS_NORMAL_SPEED


def get_services(request: Request) -> Services:
    services: Services | None = getattr(request.app.state, "services", None)
    if services is None or not services.warm_up.ready:
        raise not_ready()
    return services


async def run_blocking[T](work: Callable[..., T], *args: Any, timeout: float, what: str) -> T:
    """Runs blocking engine code in the thread pool; answers 504 when it takes too long."""
    try:
        return await asyncio.wait_for(run_in_threadpool(work, *args), timeout=timeout)
    except TimeoutError:
        raise timed_out(what) from None
