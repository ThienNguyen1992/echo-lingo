"""Reporter for tests: remembers what it was told."""

from pronunciation_svc.reporting.port import AttemptScores, Sounds


class FakeAttemptReporter:
    def __init__(self) -> None:
        self.reports: list[tuple[str, str, AttemptScores]] = []
        self.sounds: list[Sounds] = []

    async def report(
        self, user_id: str, category: str, scores: AttemptScores, sounds: Sounds = ()
    ) -> None:
        self.reports.append((user_id, category, scores))
        self.sounds.append(sounds)
