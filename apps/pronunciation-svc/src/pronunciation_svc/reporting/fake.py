"""Reporter for tests: remembers what it was told."""

from pronunciation_svc.reporting.port import AttemptScores


class FakeAttemptReporter:
    def __init__(self) -> None:
        self.reports: list[tuple[str, str, AttemptScores]] = []

    async def report(self, user_id: str, category: str, scores: AttemptScores) -> None:
        self.reports.append((user_id, category, scores))
