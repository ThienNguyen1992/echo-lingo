"""Publish events from Python services (SD-08): the same envelope as Nest, on `english.events`.

publisher = await EventPublisher.connect(settings.RABBITMQ_URL)
await publisher.publish("pronunciation.assessed", {...})   # validated before sending
await publisher.close()
"""

from typing import Any, Protocol

import aio_pika
import structlog
from aio_pika.abc import AbstractRobustConnection
from pydantic import BaseModel

from py_common.contracts import EVENTS_EXCHANGE, EventEnvelope, create_envelope
from py_common.correlation import REQUEST_ID_HEADER, current_request_id

_log = structlog.stdlib.get_logger("py_common.messaging")


class Exchange(Protocol):
    async def publish(self, message: aio_pika.Message, routing_key: str) -> Any: ...


class EventPublisher:
    def __init__(
        self, exchange: Exchange, connection: AbstractRobustConnection | None = None
    ) -> None:
        self._exchange = exchange
        self._connection = connection

    @classmethod
    async def connect(cls, url: str) -> "EventPublisher":
        """Connects (with automatic reconnection) to the exchange provisioned by infra/rabbitmq."""
        connection = await aio_pika.connect_robust(url)
        channel = await connection.channel(publisher_confirms=True)
        # passive: the topology is owned by infra/rabbitmq/definitions.json, never redeclared here.
        exchange = await channel.declare_exchange(EVENTS_EXCHANGE, passive=True)
        return cls(exchange, connection)

    async def publish(self, event_type: str, payload: BaseModel | dict[str, Any]) -> EventEnvelope:
        """Wraps the payload in an envelope (with the current request id) and publishes it."""
        envelope = create_envelope(event_type, payload, request_id=current_request_id())
        headers = {REQUEST_ID_HEADER: envelope.requestId} if envelope.requestId else {}
        message = aio_pika.Message(
            body=envelope.to_json().encode(),
            content_type="application/json",
            message_id=str(envelope.eventId),
            type=event_type,
            delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
            headers=headers,
        )
        await self._exchange.publish(message, routing_key=event_type)
        _log.info("event published", type=event_type, eventId=str(envelope.eventId))
        return envelope

    async def close(self) -> None:
        if self._connection is not None:
            await self._connection.close()
