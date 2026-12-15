from pronunciation_svc.hints.rule import AttemptView, RuleMatch

WORD_STRESS_GROUP = "word-stress"
LOW_PROSODY = 60


class StressProsodyRule:
    """Word stress shows in the prosody part only: no claim is made about a single word."""

    group = WORD_STRESS_GROUP

    def match(self, attempt: AttemptView) -> RuleMatch | None:
        if attempt.sentence.category != WORD_STRESS_GROUP or attempt.prosody >= LOW_PROSODY:
            return None
        return RuleMatch(
            word_indexes=(),
            message_vi=(
                "Trọng âm và nhịp của câu chưa giống bản mẫu: nhấn mạnh hơn vào âm tiết chính."
            ),
            weight=100 - attempt.prosody,
        )
