"""The registered rules, in the order ties are broken. One line per rule."""

from pronunciation_svc.hints.rule import HintRule
from pronunciation_svc.hints.rules.ae_vs_e import AeVsERule
from pronunciation_svc.hints.rules.consonant_cluster import ConsonantClusterRule
from pronunciation_svc.hints.rules.ed_ending import EdEndingRule
from pronunciation_svc.hints.rules.final_consonant import FinalConsonantDropRule
from pronunciation_svc.hints.rules.s_ending import SEndingRule
from pronunciation_svc.hints.rules.sh_vs_s import ShVsSRule
from pronunciation_svc.hints.rules.stress_prosody import StressProsodyRule
from pronunciation_svc.hints.rules.th_sound import ThSoundRule
from pronunciation_svc.hints.rules.vowel_length import VowelLengthRule


def default_rules() -> list[HintRule]:
    return [
        ThSoundRule(),
        FinalConsonantDropRule(),
        EdEndingRule(),
        SEndingRule(),
        ShVsSRule(),
        AeVsERule(),
        VowelLengthRule(),
        ConsonantClusterRule(),
        StressProsodyRule(),
    ]
