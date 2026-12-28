"""Tells user-svc about a scored attempt through RabbitMQ (Adapter over `EventPublisher`; R8).

It runs after the response has gone (a background task), so a slow or absent broker never delays
the learner. A failed send is tried again after 1 s, then every 5 s, inside a total time
limit, and then given up: the learner's score has already been shown, only their progress misses
that one attempt. The logs say that it happened and how often it was tried, never who, what or
how well.
"""

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any, Protocol

import structlog
from pydantic import ValidationError

from pronunciation_svc.reporting.port import AttemptScores, Sounds
from py_common.contracts import HeardSound, PronunciationAssessed
from py_common.messaging import EventPublisher

_log = structlog.stdlib.get_logger("pronunciation.reporting")

EVENT_TYPE = "pronunciation.assessed"
# 1 s + 10 pauses of 5 s: an outage of up to about a minute loses no attempt (R8).
TRIES = 12
BACKOFF_SEC = (1.0, 5.0)
TOTAL_LIMIT_SEC = 60.0


class Publisher(Protocol):
    async def publish(self, event_type: str, payload: Any) -> Any: ...

    async def close(self) -> None: ...


Connect = Callable[[], Awaitable[Publisher]]
Sleep = Callable[[float], Awaitable[None]]


# Adapter pattern (https://refactoring.guru/design-patterns/adapter):
# `aio-pika` publishing becomes the one-method `AttemptReporter`
# port, with bounded retries; tests use `FakeAttemptReporter`.
class RabbitAttemptReporter:
    def __init__(
        self,
        url: str,
        *,
        connect: Connect | None = None,
        sleep: Sleep = asyncio.sleep,
        tries: int = TRIES,
        backoff_sec: tuple[float, ...] = BACKOFF_SEC,
        total_limit_sec: float = TOTAL_LIMIT_SEC,
    ) -> None:
        self._connect = connect or (lambda: EventPublisher.connect(url))
        self._sleep = sleep
        self._tries = tries
        self._backoff = backoff_sec
        self._limit = total_limit_sec
        self._publisher: Publisher | None = None
        self._lock = asyncio.Lock()

    async def report(
        self, user_id: str, category: str, scores: AttemptScores, sounds: Sounds = ()
    ) -> None:
        """Never raises into the request: a failure is logged and the attempt is dropped."""
        try:
            payload = PronunciationAssessed(
                userId=user_id,  # type: ignore[arg-type]  # validated here: a bad id is not retried
                category=category,
                overall=scores.overall,
                accuracy=scores.accuracy,
                fluency=scores.fluency,
                prosody=scores.prosody,
                sounds=[HeardSound(expected=e, heard=h) for e, h in sounds[:300]],
            )
        except ValidationError:
            _log.warning("attempt not reported: the event is not valid")
            return
        try:
            await asyncio.wait_for(self._send_with_retries(payload), self._limit)
        except Exception as error:  # noqa: BLE001 - the learner already has their score
            _log.warning(
                "attempt not reported: giving up",
                tries=self._tries,
                reason=type(error).__name__,
            )

    async def _send_with_retries(self, payload: PronunciationAssessed) -> None:
        for attempt in range(1, self._tries + 1):
            try:
                publisher = await self._publisher_ready()
                await publisher.publish(EVENT_TYPE, payload)
                return
            except Exception:  # noqa: BLE001 - tried again below, then given up by the caller
                await self._drop_publisher()
                if attempt == self._tries:
                    raise
                await self._sleep(self._backoff[min(attempt - 1, len(self._backoff) - 1)])

    async def _publisher_ready(self) -> Publisher:
        async with self._lock:
            if self._publisher is None:
                self._publisher = await self._connect()
            return self._publisher

    async def _drop_publisher(self) -> None:
        async with self._lock:
            publisher, self._publisher = self._publisher, None
        if publisher is not None:
            try:
                await publisher.close()
            except Exception:  # noqa: BLE001 - a broken connection may refuse to close
                _log.debug("closing the broker connection failed")

    async def aclose(self) -> None:
        await self._drop_publisher()
