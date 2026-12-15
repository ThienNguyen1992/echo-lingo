"""The OpenPronounce adapter against results the real engine produced (T019, T020, FR-017)."""

import json
import math
import tempfile
from pathlib import Path

import numpy as np
import pytest

from pronunciation_svc.assessment.openpronounce_assessor import (
    OPTIONS,
    PHONE_ERROR_MIN,
    EngineResultError,
    OpenPronounceAssessor,
    extract_f0,
    to_raw,
)
from pronunciation_svc.practice.content import PracticeSentence

SAMPLES = json.loads(
    (Path(__file__).parent / "fixtures" / "openpronounce-sample.json").read_text(encoding="utf-8")
)


class StubEngine:
    """Answers like the engine and records what it was asked."""

    def __init__(self, result=None, error: Exception | None = None) -> None:
        self.result, self.error, self.calls = result, error, []

    def assess(self, waveform, text, **options):
        self.calls.append((waveform, text, options))
        if self.error:
            raise self.error
        return self.result


def _tone(seconds: float = 1.0, hz: float = 200.0) -> np.ndarray:
    t = np.arange(int(16_000 * seconds)) / 16_000
    return (0.4 * np.sin(2 * np.pi * hz * t)).astype(np.float32)


def _raw(name: str, sentence: PracticeSentence):
    return to_raw(SAMPLES[name], sentence, ())


def _by_text(raw):
    return {w.text: w for w in raw.words}


def test_a_clean_reading_keeps_the_scores_and_the_good_words(sentence) -> None:
    raw = _raw("clean", sentence)
    assert (raw.overall, raw.accuracy, raw.fluency, raw.prosody) == (79.2, 86.2, 87.2, 86.1)
    assert raw.reliable and raw.issues == () and raw.reasons == ()
    words = _by_text(raw)
    assert [w.text for w in raw.words] == [w.text for w in sentence.words]
    assert words["think"].error_confidence < 0.01
    assert all(p.status == "ok" for p in words["think"].phones)
    assert words["think"].expected == "θɪŋk" and words["think"].heard == "θɪŋk"


def test_a_th_heard_as_t_marks_the_sound_and_raises_the_word_above_its_own_confidence(
    sentence,
) -> None:
    think = _by_text(_raw("th-as-t", sentence))["think"]
    # The engine gave the word 0.006 but the sound 0.603: the word takes the higher one.
    assert think.error_confidence == pytest.approx(0.603)
    wrong = [p for p in think.phones if p.status == "wrong"]
    assert [(p.expected, p.heard) for p in wrong] == [("θ", "t")]
    assert think.heard == "tɪŋk"
    # The same sound in "path" is below the word it would not have reached alone.
    assert _by_text(_raw("th-as-t", sentence))["path"].error_confidence == pytest.approx(0.549)


def test_a_dropped_sound_is_missing_and_has_no_heard_value(sentence) -> None:
    is_word = _by_text(_raw("th-as-t", sentence))["is"]
    last = is_word.phones[-1]
    assert (last.expected, last.heard, last.status) == ("z", None, "missing")
    assert is_word.heard == "ɪ"


def test_a_word_the_engine_did_not_hear_is_missing_and_the_recording_is_not_reliable(
    sentence,
) -> None:
    raw = _raw("dropped-final", sentence)
    this = _by_text(raw)["this"]
    assert this.missing and this.error_confidence == 1.0 and this.heard == ""
    assert not raw.reliable
    assert raw.reasons == ()  # "not said: this" is not a mismatch of the whole sentence
    assert raw.overall == 47.5


def test_a_differing_sound_below_the_threshold_is_shown_as_right(sentence) -> None:
    result = json.loads(json.dumps(SAMPLES["clean"]))
    phone = result["differences"]["words"][1]["phones"][0]
    phone["heard"], phone["confidence"] = "t", PHONE_ERROR_MIN - 0.01
    think = _by_text(to_raw(result, sentence, ()))["think"]
    assert think.phones[0].status == "ok" and think.phones[0].heard == "θ"
    assert think.error_confidence < 0.01


def test_a_recording_that_does_not_match_the_sentence_gets_the_mismatch_code(sentence) -> None:
    result = {**SAMPLES["clean"], "reliable": False}
    result["reasons"] = ["the recording does not match the sentence"]
    raw = to_raw(result, sentence, ())
    assert raw.reasons == ("mismatch",) and not raw.reliable


def test_the_audio_quality_issues_of_the_engine_are_passed_on(sentence) -> None:
    result = json.loads(json.dumps(SAMPLES["clean"]))
    result["audio_quality"]["issues"] = ["noisy", "clipped"]
    assert to_raw(result, sentence, ()).issues == ("noisy", "clipped")


@pytest.mark.parametrize(
    "broken",
    [{}, {"scores": None}, {"scores": SAMPLES["clean"]["scores"], "differences": {"words": []}}],
)
def test_a_result_without_scores_or_words_is_refused_not_guessed(sentence, broken) -> None:
    with pytest.raises(EngineResultError):
        to_raw(broken, sentence, ())


def test_a_result_with_another_number_of_words_is_refused(sentence) -> None:
    result = json.loads(json.dumps(SAMPLES["clean"]))
    result["differences"]["words"].pop()
    with pytest.raises(EngineResultError):
        to_raw(result, sentence, ())


def test_the_engine_gets_the_waveform_the_sentence_and_the_offline_options(sentence) -> None:
    engine = StubEngine(SAMPLES["clean"])
    OpenPronounceAssessor(engine=engine).assess(_tone().astype(np.float64), sentence)
    waveform, text, options = engine.calls[0]
    assert waveform.dtype == np.float32 and text == "I think this is the right path."
    # Never the default mode: it would send text to Google's TTS over the network.
    assert options == dict(OPTIONS)
    assert options["acoustic"] is False and options["transcription"] is False


def test_the_pitch_is_the_services_own_with_gaps_where_there_is_no_voice(sentence) -> None:
    engine = StubEngine(SAMPLES["clean"])
    samples = np.concatenate([np.zeros(8_000, np.float32), _tone(1.0), np.zeros(8_000, np.float32)])
    f0 = OpenPronounceAssessor(engine=engine).assess(samples, sentence).f0
    assert len(f0) == math.floor(samples.size / 320) + 1
    assert f0[0] is None and f0[-1] is None
    voiced = [hz for hz in f0 if hz is not None]
    assert len(voiced) > 30 and all(abs(hz - 200) < 10 for hz in voiced)


def test_extract_f0_never_returns_zero_for_unvoiced_frames() -> None:
    assert all(hz is None or hz > 0 for hz in extract_f0(_tone(0.5)))


def test_silence_is_answered_without_calling_the_engine(sentence) -> None:
    engine = StubEngine(SAMPLES["clean"])
    raw = OpenPronounceAssessor(engine=engine).assess(np.zeros(16_000, np.float32), sentence)
    assert engine.calls == [] and raw.issues == ("silent",)
    assert all(w.missing for w in raw.words) and raw.overall == 0


def test_warm_up_runs_the_engine_once_on_a_short_sound() -> None:
    engine = StubEngine({})
    OpenPronounceAssessor(engine=engine).warm_up()
    assert len(engine.calls) == 1 and engine.calls[0][0].size == 16_000


@pytest.mark.parametrize("engine_fails", [False, True])
def test_no_file_is_written_after_success_or_after_an_engine_error(
    sentence, tmp_path, monkeypatch, engine_fails
) -> None:
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    engine = StubEngine(SAMPLES["clean"], RuntimeError("boom") if engine_fails else None)
    assessor = OpenPronounceAssessor(engine=engine)
    if engine_fails:
        with pytest.raises(RuntimeError):
            assessor.assess(_tone(), sentence)
    else:
        assessor.assess(_tone(), sentence)
    assert list(tmp_path.iterdir()) == []
