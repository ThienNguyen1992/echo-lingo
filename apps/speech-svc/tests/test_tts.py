"""Text-to-speech port, fake engine, Ogg writer, cache and factory (T014)."""

import re
import struct
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from speech_svc.errors import SpeechError
from speech_svc.settings import SpeechSettings
from speech_svc.tts.cache import CachingTts, cache_key
from speech_svc.tts.engine import VOICE_IDS, VOICES
from speech_svc.tts.factory import create_tts_engine
from speech_svc.tts.fake_engine import FakeTtsEngine
from speech_svc.tts.kokoro_engine import kokoro_lang
from speech_svc.tts.ogg import _crc32, silent_opus_ogg


def pages(data: bytes) -> list[dict]:
    """Splits an Ogg stream into pages, checking each page's CRC."""
    found, offset = [], 0
    while offset < len(data):
        assert data[offset : offset + 4] == b"OggS"
        header_type, granule, serial, sequence, crc, count = struct.unpack_from(
            "<xBqIIIB", data, offset + 4
        )
        table = data[offset + 27 : offset + 27 + count]
        size = 27 + count + sum(table)
        page = bytearray(data[offset : offset + size])
        page[22:26] = b"\0\0\0\0"
        assert _crc32(bytes(page)) == crc, "bad page CRC"
        found.append(
            {
                "type": header_type,
                "granule": granule,
                "serial": serial,
                "sequence": sequence,
                "packets": count,
                "body": data[offset + 27 + count : offset + size],
            }
        )
        offset += size
    return found


def test_the_ogg_writer_makes_a_valid_opus_stream() -> None:
    data, duration = silent_opus_ogg(1000)
    found = pages(data)
    assert duration == 1000
    assert found[0]["type"] == 0x02 and found[0]["body"].startswith(b"OpusHead")
    assert found[1]["body"].startswith(b"OpusTags")
    assert [p["sequence"] for p in found] == [0, 1, 2]
    assert found[-1]["type"] == 0x04
    assert found[-1]["granule"] == 312 + 50 * 960  # pre-skip + 50 frames of 20 ms
    assert len({p["serial"] for p in found}) == 1


def test_a_long_clip_continues_over_several_pages() -> None:
    data, duration = silent_opus_ogg(8_000)  # 400 frames > 255 per page
    found = pages(data)
    assert duration == 8_000
    assert [p["packets"] for p in found[2:]] == [255, 145]
    assert [p["type"] for p in found[2:]] == [0x00, 0x04]


def test_the_ogg_writer_makes_at_least_one_frame() -> None:
    _, duration = silent_opus_ogg(0)
    assert duration == 20


def test_the_fake_voice_is_longer_for_longer_text_and_faster_for_a_higher_rate() -> None:
    engine = FakeTtsEngine()
    short = engine.synthesize("Hi.", "af_heart", 1.0)
    long = engine.synthesize("This is a much longer sentence to say out loud.", "af_heart", 1.0)
    quick = engine.synthesize("This is a much longer sentence to say out loud.", "af_heart", 2.0)
    assert short.mime == "audio/ogg"
    assert short.duration_ms < long.duration_ms
    assert quick.duration_ms < long.duration_ms
    assert pages(long.audio)


class CountingEngine(FakeTtsEngine):
    calls = 0

    def synthesize(self, text, voice, rate):
        type(self).calls += 1
        return super().synthesize(text, voice, rate)


def test_the_cache_answers_a_repeat_from_memory_and_keys_on_voice_and_speed() -> None:
    CountingEngine.calls = 0
    cached = CachingTts(CountingEngine(), 4)
    first, hit1 = cached.synthesize("Hello", "af_heart", "normal", 1.0)
    again, hit2 = cached.synthesize("Hello", "af_heart", "normal", 1.0)
    _, hit3 = cached.synthesize("Hello", "am_michael", "normal", 1.0)
    _, hit4 = cached.synthesize("Hello", "af_heart", "slow", 0.8)
    assert (hit1, hit2, hit3, hit4) == (False, True, False, False)
    assert again is first and CountingEngine.calls == 3


class HeldEngine(CountingEngine):
    """Its first sentence takes until `release` is set."""

    calls = 0

    def __init__(self) -> None:
        self.started, self.release = threading.Event(), threading.Event()

    def synthesize(self, text, voice, rate):
        self.started.set()
        assert self.release.wait(5)
        return super().synthesize(text, voice, rate)


def test_the_same_sentence_asked_twice_at_once_is_made_once() -> None:
    HeldEngine.calls = 0
    engine = HeldEngine()
    cached = CachingTts(engine, 4)
    with ThreadPoolExecutor() as pool:
        first = pool.submit(cached.synthesize, "Hello", "af_heart", "normal", 1.0)
        assert engine.started.wait(5)
        second = pool.submit(cached.synthesize, "Hello", "af_heart", "normal", 1.0)
        engine.release.set()
        assert (first.result(5)[1], second.result(5)[1]) == (False, True)
    assert HeldEngine.calls == 1


def test_a_sentence_that_waited_too_long_is_dropped_not_made_for_nobody() -> None:
    HeldEngine.calls = 0
    engine = HeldEngine()
    cached = CachingTts(engine, 4, max_wait_sec=0.05)
    with ThreadPoolExecutor() as pool:
        first = pool.submit(cached.synthesize, "Slow one", "af_heart", "normal", 1.0)
        assert engine.started.wait(5)
        with pytest.raises(SpeechError) as late:
            cached.synthesize("Late one", "af_heart", "normal", 1.0)
        engine.release.set()
        first.result(5)
    assert late.value.status == 504
    assert HeldEngine.calls == 1
    # The next caller is served as usual.
    assert cached.synthesize("Late one", "af_heart", "normal", 1.0)[1] is False


def test_the_cache_drops_the_least_recently_used_entry() -> None:
    CountingEngine.calls = 0
    cached = CachingTts(CountingEngine(), 2)
    for text in ("one", "two"):
        cached.synthesize(text, "af_heart", "normal", 1.0)
    cached.synthesize("one", "af_heart", "normal", 1.0)  # "two" is now the oldest
    cached.synthesize("three", "af_heart", "normal", 1.0)
    assert len(cached) == 2
    assert cached.synthesize("one", "af_heart", "normal", 1.0)[1] is True
    assert cached.synthesize("two", "af_heart", "normal", 1.0)[1] is False


def test_a_cache_of_zero_entries_never_keeps_anything() -> None:
    cached = CachingTts(FakeTtsEngine(), 0)
    cached.synthesize("Hello", "af_heart", "normal", 1.0)
    assert cached.synthesize("Hello", "af_heart", "normal", 1.0)[1] is False and len(cached) == 0


def test_cache_keys_differ_for_each_part() -> None:
    keys = {
        cache_key("a b", "af_heart", "normal"),
        cache_key("a", "b", "normal"),
        cache_key("a b", "af_heart", "slow"),
        cache_key("a b", "am_michael", "normal"),
    }
    assert len(keys) == 4


def test_the_factory_builds_the_fake_engine(monkeypatch) -> None:
    assert isinstance(create_tts_engine(SpeechSettings()), FakeTtsEngine)


def test_voices_are_the_profile_voices_of_the_contracts() -> None:
    source = (Path(__file__).parents[3] / "packages/contracts/src/auth.ts").read_text("utf8")
    declared = re.search(r"VOICE_IDS = \[(.*?)\]", source, re.S)
    assert declared, "VOICE_IDS not found in packages/contracts/src/auth.ts"
    assert re.findall(r"'([a-z_]+)'", declared.group(1)) == list(VOICE_IDS)
    assert [voice.id for voice in VOICES] == list(VOICE_IDS)
    assert {voice.gender for voice in VOICES} == {"female", "male"}
    assert [voice.accent for voice in VOICES] == ["american", "american", "british", "british"]


@pytest.mark.parametrize(
    ("voice", "expected_lang"),
    [
        ("af_heart", "en-us"),
        ("am_michael", "en-us"),
        ("bf_emma", "en-gb"),
        ("bm_george", "en-gb"),
    ],
)
def test_kokoro_lang_picks_british_or_american_from_voice_id(
    voice: str, expected_lang: str
) -> None:
    assert kokoro_lang(voice) == expected_lang


@pytest.mark.parametrize("rate", [0.8, 1.0])
def test_the_fake_voice_accepts_both_speeds(rate) -> None:
    assert FakeTtsEngine().synthesize("Hello there", "af_heart", rate).duration_ms >= 300
