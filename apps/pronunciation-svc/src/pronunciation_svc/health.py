"""pronunciation-svc health: RabbitMQ is required (scores are published as events, SD-08)."""

import os
from collections.abc import Awaitable, Callable

import aio_pika

from py_common import HealthCheck
from py_common.health import DEPENDENCY_TIMEOUT_S

Probe = Callable[[], Awaitable[None]]


def rabbitmq_probe(url: str | None = None) -> Probe:
    """Opens an AMQP connection (TCP + login) and closes it right away."""

    async def probe() -> None:
        target = url or os.getenv("RABBITMQ_URL")
        if not target:
            raise RuntimeError("RABBITMQ_URL is not set")
        connection = await aio_pika.connect(target, timeout=DEPENDENCY_TIMEOUT_S)
        await connection.close()

    return probe


def rabbitmq_check(probe: Probe | None = None) -> HealthCheck:
    return HealthCheck("rabbitmq", probe or rabbitmq_probe())
