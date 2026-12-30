"""Every test runs with the fake engine: no model, no download (research R10)."""

import io
import wave

import numpy as np
import pytest
from fastapi.testclient import TestClient

from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.main import create_app
from pronunciation_svc.practice.content import PracticeSentence, PracticeWord
from pronunciation_svc.reference.fake import FakeReferenceAudio
from pronunciation_svc.reporting.fake import FakeAttemptReporter
from pronunciation_svc.settings import PronunciationSettings

AMQP = "amqp://echo:pw@rabbitmq:5672"


@pytest.fixture(autouse=True)
def fake_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in PronunciationSettings.model_fields:
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("ASSESSOR_ENGINE", "fake")
    monkeypatch.setenv("RABBITMQ_URL", AMQP)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def settings() -> PronunciationSettings:
    return PronunciationSettings(RABBITMQ_URL=AMQP, ASSESSOR_ENGINE="fake", GRAMMAR_MODEL_DIR="")


@pytest.fixture
def sentence() -> PracticeSentence:
    return PracticeSentence(
        id="th-sounds-01",
        category="th-sounds",
        text="I think this is the right path.",
        words=[
            PracticeWord(text="I", ipa="aɪ", focus=False),
            PracticeWord(text="think", ipa="θɪŋk", focus=True),
            PracticeWord(text="this", ipa="ðɪs", focus=True),
            PracticeWord(text="is", ipa="ɪz", focus=False),
            PracticeWord(text="the", ipa="ðə", focus=True),
            PracticeWord(text="right", ipa="raɪt", focus=False),
            PracticeWord(text="path", ipa="pæθ", focus=True),
        ],
        focus=["θ", "ð"],
    )


@pytest.fixture
def speech() -> np.ndarray:
    """One second of sound (not silence)."""
    t = np.arange(16_000) / 16_000
    return (np.sin(2 * np.pi * 220 * t) * 0.3).astype(np.float32)


def _make_wav(seconds: float, *, level: float = 0.3, rate: int = 16_000) -> bytes:
    t = np.arange(int(seconds * rate)) / rate
    tone = (np.sin(2 * np.pi * 440 * t) * level * 32767).astype("<i2")
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(tone.tobytes())
    return buffer.getvalue()


@pytest.fixture
def make_wav():
    """Builds a PCM WAV: `make_wav(seconds, level=0.3, rate=16000)`."""
    return _make_wav


async def _rabbit_ok() -> None:
    return None


@pytest.fixture
def reporter() -> FakeAttemptReporter:
    return FakeAttemptReporter()


@pytest.fixture
def reference_audio() -> FakeReferenceAudio:
    return FakeReferenceAudio()


@pytest.fixture
def make_client(settings, reporter, reference_audio):
    """`make_client(assessor=None, reference=None, **setting_changes)` on the shipped content."""

    def build(assessor=None, reference=None, grammar=None, **changes) -> TestClient:
        chosen = settings.model_copy(update=changes) if changes else settings
        app = create_app(
            chosen,
            assessor=assessor or FakeAssessor(),
            reference=reference or reference_audio,
            reporter=reporter,
            grammar=grammar,
            probe=_rabbit_ok,
        )
        return TestClient(app)

    return build


@pytest.fixture
def client(make_client):
    with make_client() as running:
        yield running
