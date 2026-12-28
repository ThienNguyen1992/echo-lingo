"""Pydantic mirrors of the event contracts in packages/contracts/src/events (SD-08, research R9).

Kept in step with the zod schemas by tests/test_contract_fixtures.py: the same fixture files must
pass or fail on both sides. Models are strict like zod: unknown fields are errors and numbers are
never parsed from strings.
"""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, Strict, StringConstraints

EVENTS_EXCHANGE = "english.events"
EVENTS_DLX = "english.events.dlx"
EVENTS_DEAD_QUEUE = "english.events.dead"

EVENT_TYPE_PATTERN = r"^[a-z]+(\.[a-z_]+)+$"
REQUEST_ID_PATTERN = r"^[A-Za-z0-9-]{8,64}$"

Score = Annotated[float, Strict(), Field(ge=0, le=100)]
Count = Annotated[int, Strict(), Field(ge=0)]
ConversationMode = Literal["free", "topic", "custom", "image"]
ReviewKind = Literal["mistake", "word", "phrase"]
ReviewGroup = Literal["pronunciation", "grammar", "vocabulary", "expression"]
ITEM_KEY_PATTERN = r"^[0-9a-f]{16}$"


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SessionEnded(_Strict):
    userId: uuid.UUID  # noqa: N815 - JSON field names from the contract
    sessionId: uuid.UUID  # noqa: N815
    mode: ConversationMode
    durationSec: Count  # noqa: N815
    turnCount: Count  # noqa: N815


class SessionReportReady(_Strict):
    userId: uuid.UUID  # noqa: N815
    sessionId: uuid.UUID  # noqa: N815
    wpm: Annotated[float, Strict(), Field(ge=0)]
    correctionCount: Count  # noqa: N815
    # Required key, null when nothing was scored in the session.
    pronunciationAvg: Score | None  # noqa: N815


class SessionReportRequested(_Strict):
    userId: uuid.UUID  # noqa: N815
    sessionId: uuid.UUID  # noqa: N815


class ReviewItem(_Strict):
    itemKey: Annotated[str, Strict(), Field(pattern=ITEM_KEY_PATTERN)]  # noqa: N815
    kind: ReviewKind
    group: ReviewGroup
    prompt: Annotated[
        str, Strict(), StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
    ]
    answer: Annotated[
        str, Strict(), StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
    ]
    example: (
        Annotated[
            str, Strict(), StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
        ]
        | None
    ) = None


class SessionReviewItemsReady(_Strict):
    userId: uuid.UUID  # noqa: N815
    sessionId: uuid.UUID  # noqa: N815
    items: Annotated[list[ReviewItem], Field(min_length=1, max_length=40)]


class HeardSound(_Strict):
    """One sound of a practice sentence as heard; `heard: ""` is a sound left out."""

    expected: Annotated[str, Field(min_length=1, max_length=4)]
    heard: Annotated[str, Field(max_length=4)]


class PronunciationAssessed(_Strict):
    userId: uuid.UUID  # noqa: N815
    category: Annotated[str, Field(min_length=1)]
    overall: Score
    accuracy: Score
    fluency: Score
    prosody: Score
    sounds: Annotated[list[HeardSound], Field(max_length=300)] = []


class UserDeleted(_Strict):
    """Feature 015: the learner id and nothing else (python services keep no learner data)."""

    userId: uuid.UUID  # noqa: N815


# Payload model and current version of each event type (packages/contracts EVENT_PAYLOADS).
EVENT_PAYLOADS: dict[str, tuple[type[_Strict], int]] = {
    "session.ended": (SessionEnded, 1),
    "session.report_ready": (SessionReportReady, 1),
    "session.report_requested": (SessionReportRequested, 1),
    "session.review_items_ready": (SessionReviewItemsReady, 1),
    "pronunciation.assessed": (PronunciationAssessed, 1),
    "user.deleted": (UserDeleted, 1),
}
EVENT_TYPES = tuple(EVENT_PAYLOADS)


class EventEnvelope[P: BaseModel](_Strict):
    """data-model.md EventEnvelope<T> - contracts/event-envelope.schema.json."""

    eventId: uuid.UUID  # noqa: N815
    type: Annotated[str, Field(pattern=EVENT_TYPE_PATTERN)]
    version: Annotated[int, Strict(), Field(ge=1)]
    occurredAt: AwareDatetime  # noqa: N815
    requestId: Annotated[str, Field(pattern=REQUEST_ID_PATTERN)] | None = None  # noqa: N815
    payload: P

    def to_json(self) -> str:
        return self.model_dump_json(exclude_none=True)


def parse_event(data: Any) -> EventEnvelope:
    """Validates an incoming event: its type must be known, then envelope + payload."""
    event_type = data.get("type") if isinstance(data, dict) else None
    if event_type not in EVENT_PAYLOADS:
        raise ValueError(f"Unknown event type: {event_type!r}")
    payload_model, _version = EVENT_PAYLOADS[event_type]
    return EventEnvelope[payload_model].model_validate(data)  # type: ignore[valid-type]


def create_envelope(
    event_type: str, payload: BaseModel | dict[str, Any], request_id: str | None = None
) -> EventEnvelope:
    """Builds a valid envelope (new eventId, current UTC time, current version)."""
    if event_type not in EVENT_PAYLOADS:
        raise ValueError(f"Unknown event type: {event_type!r}")
    payload_model, version = EVENT_PAYLOADS[event_type]
    data = payload.model_dump(mode="json") if isinstance(payload, BaseModel) else payload
    return EventEnvelope[payload_model].model_validate(  # type: ignore[valid-type]
        {
            "eventId": str(uuid.uuid4()),
            "type": event_type,
            "version": version,
            "occurredAt": datetime.now(UTC).isoformat(timespec="milliseconds"),
            "requestId": request_id,
            "payload": data,
        }
    )
