import asyncio
import json

import aio_pika
import pytest
from pydantic import ValidationError

from py_common.contracts import parse_event
from py_common.correlation import _request_id
from py_common.messaging import EventPublisher

PAYLOAD = {
    "userId": "7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10",
    "category": "th-sounds",
    "overall": 81,
    "accuracy": 78.5,
    "fluency": 90,
    "prosody": 75,
}


class FakeExchange:
    def __init__(self) -> None:
        self.sent: list[tuple[aio_pika.Message, str]] = []

    async def publish(self, message: aio_pika.Message, routing_key: str) -> None:
        self.sent.append((message, routing_key))


def test_publishes_a_valid_envelope_with_the_current_request_id() -> None:
    exchange = FakeExchange()
    token = _request_id.set("py-publish-0001")
    try:
        envelope = asyncio.run(EventPublisher(exchange).publish("pronunciation.assessed", PAYLOAD))
    finally:
        _request_id.reset(token)

    [(message, routing_key)] = exchange.sent
    body = json.loads(message.body)
    assert routing_key == "pronunciation.assessed"
    assert message.message_id == str(envelope.eventId)
    assert message.delivery_mode == aio_pika.DeliveryMode.PERSISTENT
    assert message.headers == {"x-request-id": "py-publish-0001"}
    assert parse_event(body).requestId == "py-publish-0001"
    assert body["payload"]["category"] == "th-sounds"


def test_refuses_to_publish_an_invalid_payload() -> None:
    exchange = FakeExchange()
    with pytest.raises(ValidationError):
        asyncio.run(
            EventPublisher(exchange).publish("pronunciation.assessed", {**PAYLOAD, "overall": 150})
        )
    assert exchange.sent == []
