"""RabbitAttemptReporter: the contract payload, bounded retries, no learner data in logs (T069)."""

import asyncio

import pytest

from pronunciation_svc.reporting.port import AttemptScores
from pronunciation_svc.reporting.rabbit import TOTAL_LIMIT_SEC, TRIES, RabbitAttemptReporter
from py_common import configure_logging
from py_common.contracts import create_envelope, parse_event

USER = "7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10"
SCORES = AttemptScores(overall=72.5, accuracy=68, fluency=80, prosody=70)


class FakePublisher:
    def __init__(self, failures: int = 0) -> None:
        self.failures = failures
        self.sent: list[tuple[str, object]] = []
        self.closed = 0

    async def publish(self, event_type: str, payload: object) -> None:
        if self.failures:
            self.failures -= 1
            raise ConnectionError("broker down")
        self.sent.append((event_type, payload))

    async def close(self) -> None:
        self.closed += 1


class Broker:
    """Hands out publishers and remembers every connection attempt and every pause."""

    def __init__(self, publisher: FakePublisher, connect_failures: int = 0) -> None:
        self.publisher = publisher
        self.connect_failures = connect_failures
        self.connects = 0
        self.pauses: list[float] = []

    async def connect(self) -> FakePublisher:
        self.connects += 1
        if self.connect_failures:
            self.connect_failures -= 1
            raise ConnectionError("cannot connect")
        return self.publisher

    async def sleep(self, seconds: float) -> None:
        self.pauses.append(seconds)


def reporter(broker: Broker, **options) -> RabbitAttemptReporter:
    return RabbitAttemptReporter("amqp://x", connect=broker.connect, sleep=broker.sleep, **options)


@pytest.mark.anyio
async def test_publishes_the_contract_payload_with_the_user_id_from_the_header() -> None:
    publisher = FakePublisher()
    await reporter(Broker(publisher)).report(USER, "th-sounds", SCORES)
    [(event_type, payload)] = publisher.sent
    assert event_type == "pronunciation.assessed"
    body = payload.model_dump(mode="json")
    assert body == {
        "userId": USER,
        "category": "th-sounds",
        "overall": 72.5,
        "accuracy": 68,
        "fluency": 80,
        "prosody": 70,
        "sounds": [],
    }
    # The same payload is accepted by the shared envelope contract.
    assert parse_event(create_envelope(event_type, payload).model_dump(mode="json"))


@pytest.mark.anyio
async def test_the_sounds_heard_go_with_the_attempt() -> None:
    publisher = FakePublisher()
    sounds = (("\u03b8", "t"), ("s", ""))
    await reporter(Broker(publisher)).report(USER, "th-sounds", SCORES, sounds)
    [(event_type, payload)] = publisher.sent
    assert payload.model_dump(mode="json")["sounds"] == [
        {"expected": "\u03b8", "heard": "t"},
        {"expected": "s", "heard": ""},
    ]
    assert parse_event(create_envelope(event_type, payload).model_dump(mode="json"))


@pytest.mark.anyio
async def test_one_connection_serves_many_reports() -> None:
    broker = Broker(FakePublisher())
    sender = reporter(broker)
    for _ in range(3):
        await sender.report(USER, "th-sounds", SCORES)
    assert broker.connects == 1 and len(broker.publisher.sent) == 3


@pytest.mark.anyio
async def test_a_failed_send_is_tried_again_with_growing_pauses_and_a_new_connection() -> None:
    publisher = FakePublisher(failures=2)
    broker = Broker(publisher)
    await reporter(broker).report(USER, "th-sounds", SCORES)
    assert len(publisher.sent) == 1  # the third try got through
    assert broker.pauses == [1.0, 5.0]
    assert broker.connects == 3 and publisher.closed == 2


@pytest.mark.anyio
async def test_it_keeps_trying_for_most_of_a_minute_then_gives_up_without_raising(capsys) -> None:
    configure_logging("pronunciation-svc", "info")
    publisher = FakePublisher(failures=99)
    broker = Broker(publisher)
    await reporter(broker).report(USER, "th-sounds", SCORES)  # no exception reaches the caller
    assert publisher.sent == [] and broker.connects == TRIES
    assert 50 <= sum(broker.pauses) < TOTAL_LIMIT_SEC
    logged = capsys.readouterr()
    text = logged.out + logged.err
    assert "giving up" in text
    for private in (USER, "th-sounds", "72.5"):
        assert private not in text, f"{private!r} reached the logs"


@pytest.mark.anyio
async def test_a_broker_that_cannot_be_reached_is_also_given_up_on() -> None:
    broker = Broker(FakePublisher(), connect_failures=99)
    await reporter(broker).report(USER, "th-sounds", SCORES)
    assert broker.connects == TRIES and broker.publisher.sent == []


@pytest.mark.anyio
async def test_the_total_time_limit_stops_a_stuck_broker() -> None:
    async def never() -> FakePublisher:
        await asyncio.sleep(3600)
        raise AssertionError("unreachable")

    sender = RabbitAttemptReporter("amqp://x", connect=never, total_limit_sec=0.05)
    await asyncio.wait_for(sender.report(USER, "th-sounds", SCORES), 2)


@pytest.mark.anyio
async def test_an_id_that_is_not_a_uuid_is_dropped_without_a_try() -> None:
    broker = Broker(FakePublisher())
    await reporter(broker).report("not-a-uuid", "th-sounds", SCORES)
    assert broker.connects == 0 and broker.publisher.sent == []


@pytest.mark.anyio
async def test_closing_releases_the_connection() -> None:
    publisher = FakePublisher()
    sender = reporter(Broker(publisher))
    await sender.report(USER, "th-sounds", SCORES)
    await sender.aclose()
    assert publisher.closed == 1


def test_only_ok_attempts_are_reported_and_with_the_header_user(make_client, reporter, make_wav):
    """Through the API: `ok` is reported once with the caller's id; a silent take is not."""
    with make_client() as client:
        headers = {"x-user-id": USER}
        files = {"audio": ("a.wav", make_wav(1.5), "audio/wav")}
        ok = client.post(
            "/assess", files=files, data={"sentenceId": "th-sounds-01"}, headers=headers
        )
        quiet = {"audio": ("a.wav", make_wav(1.0, level=0), "audio/wav")}
        client.post("/assess", files=quiet, data={"sentenceId": "th-sounds-01"}, headers=headers)
    assert ok.json()["quality"] == "ok"
    assert [(user, category) for user, category, _ in reporter.reports] == [(USER, "th-sounds")]
