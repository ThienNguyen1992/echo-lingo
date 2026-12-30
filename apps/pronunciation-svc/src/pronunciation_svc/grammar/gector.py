"""GECToR (Omelianchuk et al., 2020, https://github.com/grammarly/gector) without AllenNLP.

RoBERTa gives each word of a sentence one of 5,000 tags; carrying them out repairs the sentence.
These are the weights of 2024 (Omelianchuk et al., "Pillars of Grammatical Error Correction"), on
RoBERTa large: about 0.2 s a sentence on a CPU, 1.5 GB of memory. The model files are not part of
this repository (docs/adr/0014).
"""

import re
from pathlib import Path

import torch
from tokenizers import ByteLevelBPETokenizer
from transformers import RobertaConfig, RobertaModel

from pronunciation_svc.grammar.tags import KEEP, apply_tags, join_words, split_words

_MODEL, _LABELS, _VERBS = "gector-2024-roberta-large.th", "labels.txt", "verb-form-vocab.txt"
_ENCODER = "text_field_embedder.token_embedder_bert.bert_model."
_TAGS = "tag_labels_projection_layer._module."
_START = 50265  # the word "$START", added to RoBERTa's vocabulary in the training
_PASSES, _PIECES = 5, 5  # as in the original code
# shortcut: a longer sentence is not repaired (the model reads 512 pieces); cut it when needed.
_WORDS = 100
_SENTENCE_END = re.compile(r"(?<=[.!?])(\s+)")


class Gector:
    def __init__(self, folder: Path) -> None:
        weights = torch.load(folder / _MODEL, map_location="cpu", weights_only=True)
        config = RobertaConfig(
            vocab_size=_START + 1,
            hidden_size=1024,
            num_hidden_layers=24,
            num_attention_heads=16,
            intermediate_size=4096,
            max_position_embeddings=514,
            type_vocab_size=1,
            layer_norm_eps=1e-5,
        )
        self._encoder = RobertaModel(config, add_pooling_layer=False).eval()
        self._encoder.load_state_dict(
            {
                name.removeprefix(_ENCODER): value
                for name, value in weights.items()
                if name.startswith(_ENCODER)
                and not name.endswith("position_ids")
                and ".pooler." not in name
            },
            assign=True,  # no second copy of 1.4 GB
        )
        self._tag_weight, self._tag_bias = weights[f"{_TAGS}weight"], weights[f"{_TAGS}bias"]
        self._labels = (folder / _LABELS).read_text(encoding="utf-8").splitlines()
        self._bpe = ByteLevelBPETokenizer(str(folder / "vocab.json"), str(folder / "merges.txt"))
        self._verb_forms: dict[str, str] = {}
        for line in (folder / _VERBS).read_text(encoding="utf-8").splitlines():
            forms, tags = line.split(":")
            old, new = forms.split("_")
            self._verb_forms.setdefault(f"{old}_{tags}", new)

    def repaired(self, text: str, keep_bonus: float) -> str:
        """`text` without its mistakes; a higher `keep_bonus` (0 to 1) changes less."""
        parts = _SENTENCE_END.split(text)
        return "".join(
            part if part.isspace() else self._sentence(part, keep_bonus) for part in parts
        )

    def _sentence(self, sentence: str, keep_bonus: float) -> str:
        seen = {sentence}
        for _ in range(_PASSES):
            words = split_words(sentence)
            if not 3 <= len(words) <= _WORDS:
                break
            tags = self._tags([word.text for word in words], keep_bonus)
            if all(tag == KEEP for tag in tags):
                break
            sentence = join_words(apply_tags(words, tags, self._verb_forms))
            if sentence in seen:
                break
            seen.add(sentence)
        return sentence

    @torch.inference_mode()
    def _tags(self, words: list[str], keep_bonus: float) -> list[str]:
        pieces, first = [_START], [0]
        for word in words:
            first.append(len(pieces))
            pieces += self._bpe.encode(f" {word}").ids[:_PIECES]
        hidden = self._encoder(torch.tensor([pieces])).last_hidden_state[0, first]
        chances = torch.softmax(hidden @ self._tag_weight.T + self._tag_bias, dim=-1)
        chances[:, 0] += keep_bonus  # the first label is $KEEP
        return [self._labels[index] for index in chances.argmax(dim=-1).tolist()]
