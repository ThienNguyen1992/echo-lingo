"""What the routes use, built once at start-up and kept on `app.state`."""

from dataclasses import dataclass

from fastapi import Request

from pronunciation_svc.assessment.limits import ConcurrencyLimitedAssessor
from pronunciation_svc.errors import not_ready
from pronunciation_svc.hints.engine import HintEngine
from pronunciation_svc.practice.content import PracticeContent
from pronunciation_svc.reference.port import ReferenceAudio
from pronunciation_svc.reporting.port import AttemptReporter
from pronunciation_svc.settings import PronunciationSettings
from py_common import WarmUp


@dataclass
class Services:
    settings: PronunciationSettings
    warm_up: WarmUp
    content: PracticeContent
    assessor: ConcurrencyLimitedAssessor
    hints: HintEngine
    # The HTTP and RabbitMQ adapters arrive with the phases that need them (6 and 8): without
    # one the matching step is skipped (the model pitch is null, the attempt is not reported).
    reference: ReferenceAudio | None
    reporter: AttemptReporter | None


def get_services(request: Request) -> Services:
    services: Services | None = getattr(request.app.state, "services", None)
    if services is None or not services.warm_up.ready:
        raise not_ready()
    return services
