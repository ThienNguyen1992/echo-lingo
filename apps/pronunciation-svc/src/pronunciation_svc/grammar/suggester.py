"""The grammar model behind a port: optional, because its files are downloaded by hand."""

import asyncio
from pathlib import Path
from typing import Protocol

from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from py_common import get_logger

_log = get_logger("pronunciation-svc.grammar")
# Chosen on 240 sentences of real learners, checked on 240 others (docs/metrics.md).
_POSSIBLE, _CERTAIN = 0.2, 0.5
_AT_ONCE = 2


class GrammarModel(Protocol):
    def repaired(self, text: str, keep_bonus: float) -> str: ...


class GrammarResult(BaseModel):
    """The text repaired twice; both null when this installation has no grammar model."""

    possible: str | None = None
    """Everything the model takes for a mistake."""
    certain: str | None = None
    """Only the mistakes it is surer about."""


def load_grammar_model(folder: str) -> GrammarModel | None:
    path = Path(folder).expanduser()
    if not folder or not path.is_dir():
        _log.info("no grammar model: corrections have no second opinion")
        return None
    try:
        # Imported here so the tests and CI never load the model libraries.
        from pronunciation_svc.grammar.gector import Gector

        return Gector(path)
    except Exception as error:  # noqa: BLE001 - scoring must start without this model
        _log.error("the grammar model could not be loaded", reason=type(error).__name__)
        return None


class GrammarSuggester:
    def __init__(self, model: GrammarModel | None) -> None:
        self._model = model
        self._slots = asyncio.Semaphore(_AT_ONCE)

    async def suggest(self, text: str) -> GrammarResult:
        if self._model is None:
            return GrammarResult()
        async with self._slots:
            return await run_in_threadpool(self._both, self._model, text)

    @staticmethod
    def _both(model: GrammarModel, text: str) -> GrammarResult:
        possible = model.repaired(text, _POSSIBLE)
        # What is not even possible is never certain: a right message needs one run.
        certain = text if possible == text else model.repaired(text, _CERTAIN)
        return GrammarResult(possible=possible, certain=certain)
