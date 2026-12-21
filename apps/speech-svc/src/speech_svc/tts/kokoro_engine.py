"""Voices on Kokoro-82M through kokoro-onnx (Adapter, Singleton).

https://refactoring.guru/design-patterns/adapter — the library's types stay in this module;
callers see `Speech` (opus in Ogg). The model is loaded once by the app's `lifespan` (Singleton)
and warmed up, so no request pays for the load. The model files (~115 MB, int8) are downloaded
into the model cache on the first start and reused afterwards (FR-018).
"""

import logging
import os
import threading
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np

from speech_svc.tts.encoder import encode_opus
from speech_svc.tts.engine import Speech

logger = logging.getLogger(__name__)

_RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
MODEL_FILE = "kokoro-v1.0.int8.onnx"
VOICES_FILE = "voices-v1.0.bin"
_DOWNLOAD_TIMEOUT_SEC = 120


def ensure_model_files(cache_dir: str) -> tuple[Path, Path]:
    """The model and voices files in `cache_dir`, downloaded on first use."""
    folder = Path(cache_dir) / "kokoro"
    folder.mkdir(parents=True, exist_ok=True)
    for name in (MODEL_FILE, VOICES_FILE):
        target = folder / name
        if target.exists() and target.stat().st_size > 0:
            continue
        logger.info("downloading %s (first start only)", name)
        partial = target.with_suffix(target.suffix + ".part")
        # The URL is a fixed https constant above, never user input.
        with (
            urllib.request.urlopen(  # noqa: S310
                f"{_RELEASE}/{name}", timeout=_DOWNLOAD_TIMEOUT_SEC
            ) as response,
            partial.open("wb") as out,
        ):
            while chunk := response.read(1 << 20):
                out.write(chunk)
        os.replace(partial, target)  # a half-downloaded file is never mistaken for a model
    return folder / MODEL_FILE, folder / VOICES_FILE


def kokoro_lang(voice: str) -> str:
    """Chọn mã ngôn ngữ Kokoro theo tiền tố giọng (`b…` → Anh–Anh `en-gb`, còn lại `en-us`)."""
    return "en-gb" if voice.startswith("b") else "en-us"


class KokoroEngine:
    def __init__(self, cache_dir: str) -> None:
        self._cache_dir = cache_dir
        self._kokoro: Any = None
        # onnxruntime sessions are thread-safe, but one sentence at a time keeps the first
        # sentence fast when several are asked together (the caller already limits it to 2).
        self._lock = threading.Lock()

    def warm_up(self) -> None:
        """Load the model (downloads it on the first run) and say one short phrase."""
        from kokoro_onnx import Kokoro

        model, voices = ensure_model_files(self._cache_dir)
        logger.info("loading speech synthesis model")
        self._kokoro = Kokoro(str(model), str(voices))
        self.render("Hello.", "af_heart", 1.0)
        logger.info("speech synthesis model ready")

    def render(self, text: str, voice: str, rate: float) -> tuple[np.ndarray, int]:
        """Raw samples (float32 mono) and their sample rate."""
        if self._kokoro is None:
            raise RuntimeError("the voice model is not loaded")
        with self._lock:
            samples, sample_rate = self._kokoro.create(
                text, voice=voice, speed=rate, lang=kokoro_lang(voice)
            )
        return np.asarray(samples, dtype=np.float32), int(sample_rate)

    def synthesize(self, text: str, voice: str, rate: float) -> Speech:
        samples, sample_rate = self.render(text, voice, rate)
        audio = encode_opus(samples, sample_rate)
        return Speech(
            audio=audio, mime="audio/ogg", duration_ms=round(samples.size * 1000 / sample_rate)
        )
