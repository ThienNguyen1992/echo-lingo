"""speech-svc health: a `models` check plus a warm-up flag (data-model.md ServiceHealth.status).

The service reports `starting` until its models are loaded. Feature 004 loads the STT/TTS models
before calling `mark_ready()`; until then there is nothing to load, so startup marks it ready.
"""

from py_common import HealthCheck


class WarmUp:
    def __init__(self) -> None:
        self._ready = False

    @property
    def ready(self) -> bool:
        return self._ready

    def mark_ready(self) -> None:
        self._ready = True

    def models_check(self) -> HealthCheck:
        async def probe() -> None:
            if not self._ready:
                raise RuntimeError("warming up")

        # Optional: models still loading means `starting`, not `down`.
        return HealthCheck("models", probe, required=False)
