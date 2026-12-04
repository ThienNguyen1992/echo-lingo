"""pronunciation-svc health: RabbitMQ is required (scores are published as events, SD-08)."""

from collections.abc import Awaitable, Callable

import aio_pika

from py_common import HealthCheck
from py_common.health import DEPENDENCY_TIMEOUT_S

Probe = Callable[[], Awaitable[None]]


def rabbitmq_probe(url: str) -> Probe:
    """Opens an AMQP connection (TCP + login) and closes it right away."""

    async def probe() -> None:
        connection = await aio_pika.connect(url, timeout=DEPENDENCY_TIMEOUT_S)
        await connection.close()

    return probe


def rabbitmq_check(probe: Probe) -> HealthCheck:
    return HealthCheck("rabbitmq", probe)
