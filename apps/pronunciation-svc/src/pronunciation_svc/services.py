"""What the routes use, built once at start-up and kept on `app.state`."""

from dataclasses import dataclass

from fastapi import Request

from pronunciation_svc.assessment.limits import ConcurrencyLimitedAssessor
from pronunciation_svc.errors import not_ready
from pronunciation_svc.grammar.suggester import GrammarSuggester
from pronunciation_svc.hints.engine import HintEngine
from pronunciation_svc.practice.content import PracticeContent
from pronunciation_svc.reference.port import ReferenceContours
from pronunciation_svc.reporting.port import AttemptReporter
from pronunciation_svc.settings import PronunciationSettings
from py_common import WarmUp


# Singleton pattern (https://refactoring.guru/design-patterns/singleton):
# one loaded engine, one content set and one reporter per
# process, built in the lifespan of `main.py` and shared by every request.
@dataclass
class Services:
    settings: PronunciationSettings
    warm_up: WarmUp
    content: PracticeContent
    assessor: ConcurrencyLimitedAssessor
    hints: HintEngine
    # Without a model-voice source the model pitch is null; without a reporter (phase 8) the
    # attempt is not reported.
    reference: ReferenceContours | None
    reporter: AttemptReporter | None
    grammar: GrammarSuggester


def get_services(request: Request) -> Services:
    services: Services | None = getattr(request.app.state, "services", None)
    if services is None or not services.warm_up.ready:
        raise not_ready()
    return services
