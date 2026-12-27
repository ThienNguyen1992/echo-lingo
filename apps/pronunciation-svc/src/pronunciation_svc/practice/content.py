"""Practice content: sound groups, sentences, minimal pairs, words and sounds (data-model.md, R7).

The files are read once at start-up; a malformed file stops the service with a message that names
the file and the problem, so a typo never reaches a learner. Shipping the right amount of content
(8 groups, 5-8 sentences each) is checked by the content tests of the phases that add it.
"""

import json
import re
from pathlib import Path
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    field_validator,
    model_validator,
)

DATA_DIR = Path(__file__).parent / "data"
_KEBAB = r"^[a-z0-9]+(-[a-z0-9]+)*$"
_PUNCTUATION = re.compile(r'[.,!?;:"“”]')
_ENDS_WITH_PUNCTUATION = re.compile(r"[.!?]$")

Kebab = Annotated[str, Field(pattern=_KEBAB, max_length=40)]


# The sounds the scoring engine writes (CMUdict through openpronounce's `normalize_phones`).
PHONES = frozenset(
    "p b t d k ɡ f v θ ð s z ʃ ʒ tʃ dʒ h m n ŋ l ɹ w j "
    "i ɪ ɛ æ ɑ ʌ ə ɚ ʊ u eɪ aɪ ɔɪ aʊ oʊ ɑɹ ɛɹ ɪɹ oɹ ʊɹ əl".split()
)


def _engine_sounds(phones: list[str]) -> list[str]:
    unknown = [p for p in phones if p not in PHONES]
    if unknown:
        raise ValueError(f"unknown sounds {unknown}; run scripts/gen-word-phones.py")
    return phones


Phones = Annotated[list[str], AfterValidator(_engine_sounds)]


class ContentError(ValueError):
    """A content file that cannot be used."""


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class PracticeCategory(_Strict):
    id: Kebab
    nameVi: str = Field(min_length=1, max_length=60)  # noqa: N815
    descriptionVi: str = Field(min_length=1, max_length=200)  # noqa: N815
    exampleSound: str = Field(min_length=1, max_length=12)  # noqa: N815
    tipVi: str = Field(min_length=1, max_length=600)  # noqa: N815
    mouthVi: str = Field(min_length=1, max_length=300)  # noqa: N815
    illustration: str = Field(min_length=5, max_length=80, pattern=r"^[A-Za-z0-9._-]+\.svg$")
    order: int = Field(ge=1, le=9)


class PracticeWord(_Strict):
    text: str = Field(min_length=1, max_length=30)
    ipa: str = Field(min_length=1, max_length=40)
    focus: bool


class PracticeSentence(_Strict):
    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*-\d{2}$")
    category: Kebab
    text: str = Field(min_length=10, max_length=120)
    words: list[PracticeWord] = Field(min_length=3, max_length=12)
    focus: list[str] = Field(default_factory=list, max_length=3)
    phones: Phones = Field(default_factory=list)

    @field_validator("text")
    @classmethod
    def _ends_with_punctuation(cls, text: str) -> str:
        if not _ENDS_WITH_PUNCTUATION.search(text):
            raise ValueError("must end with . ! or ?")
        return text

    @model_validator(mode="after")
    def _words_match_text(self) -> "PracticeSentence":
        spoken = " ".join(_PUNCTUATION.sub("", self.text).split())
        listed = " ".join(word.text for word in self.words)
        if spoken != listed:
            raise ValueError(f"words ({listed!r}) do not match the text ({spoken!r})")
        if not self.id.startswith(f"{self.category}-"):
            raise ValueError("id must start with the category id")
        return self


CUSTOM_CATEGORY = "custom"
CUSTOM_TEXT_MAX = 200
_APOSTROPHES = str.maketrans({"’": "'", "‘": "'"})
_ENGINE_WORD = re.compile(r"\b[\w']+\b")


def custom_sentence(text: str) -> PracticeSentence:
    """A sentence made on the spot from the learner's own words (Say it again, feature 012).

    It belongs to no sound group and is never stored or listed, so the checks of the content files
    (length, punctuation, ids) do not apply: it is built without them. Words are split with the
    scoring engine's own expression after turning curly apostrophes straight, so hyphenated words
    and dashes match the engine word for word while a contraction stays one word ("I'm"). Callers
    check `text` first.
    """
    # The engine reads `text` itself, so it must get the same apostrophes `words` were split on.
    text = text.translate(_APOSTROPHES)
    words = [
        PracticeWord.model_construct(text=word, ipa=word.lower(), focus=False)
        for word in _ENGINE_WORD.findall(text)
    ]
    return PracticeSentence.model_construct(
        id=CUSTOM_CATEGORY, category=CUSTOM_CATEGORY, text=text, words=words, focus=[]
    )


def can_be_scored(text: str) -> bool:
    """Whether `text` has a word, and every word has a letter a-z or a digit.

    The engine has no sounds for a word without one ("à") and fails on the whole sentence.
    """
    words = _ENGINE_WORD.findall(text)
    return bool(words) and all(re.search(r"[A-Za-z0-9]", word) for word in words)


class PairWord(_Strict):
    text: str = Field(min_length=1, max_length=20, pattern=r"^[a-z]+$")
    ipa: str = Field(min_length=1, max_length=30)
    meaningVi: str = Field(min_length=1, max_length=40)  # noqa: N815


class KnownWord(_Strict):
    """A common word with its meaning and sounds, to name what a listener might hear instead."""

    text: str = Field(min_length=1, max_length=30, pattern=r"^[A-Za-z']+$")
    meaningVi: str = Field(min_length=1, max_length=40)  # noqa: N815
    phones: Phones = Field(min_length=1, max_length=20)


class MinimalPair(_Strict):
    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*-pair-\d{2}$")
    category: Kebab
    a: PairWord
    b: PairWord

    @model_validator(mode="after")
    def _two_different_words(self) -> "MinimalPair":
        if self.a.text == self.b.text or self.a.ipa == self.b.ipa:
            raise ValueError("a and b must be different words with different sounds")
        if not self.id.startswith(f"{self.category}-pair-"):
            raise ValueError("id must be <category>-pair-<nn>")
        return self


class Sound(_Strict):
    """One tile of the sound chart: how to say the sound and how Vietnamese learners miss it."""

    id: Kebab
    symbol: str
    kind: Literal["consonant", "vowel", "combined"]
    examples: list[str] = Field(min_length=3, max_length=3)
    howVi: str = Field(min_length=1, max_length=300)  # noqa: N815
    vnTrapVi: str = Field(min_length=1, max_length=300)  # noqa: N815
    groupId: Kebab | None  # noqa: N815


class PracticeContent:
    """Immutable view of the loaded files, in display order."""

    def __init__(
        self,
        categories: list[PracticeCategory],
        sentences: list[PracticeSentence],
        pairs: list[MinimalPair] | None = None,
        words: list[KnownWord] | None = None,
        sounds: list[Sound] | None = None,
    ) -> None:
        self.categories = tuple(sorted(categories, key=lambda c: c.order))
        self.sentences = tuple(sentences)
        # Ordered by group, then id, as GET /practice/pairs lists them.
        self.pairs = tuple(sorted(pairs or (), key=lambda p: (p.category, p.id)))
        self._category_by_id = {c.id: c for c in self.categories}
        self._sentence_by_id = {s.id: s for s in self.sentences}
        self.words = tuple(words or ())
        self.sounds = tuple(sounds or ())
        self._word_by_text = {w.text.lower(): w for w in self.words}
        # Words that sound the same ("sea", "see"): the first one listed stands for them.
        self._word_by_phones = {tuple(w.phones): w for w in reversed(self.words)}

    def category(self, category_id: str) -> PracticeCategory | None:
        return self._category_by_id.get(category_id)

    def sentence(self, sentence_id: str) -> PracticeSentence | None:
        return self._sentence_by_id.get(sentence_id)

    def sentences_in(self, category_id: str) -> tuple[PracticeSentence, ...]:
        return tuple(s for s in self.sentences if s.category == category_id)

    def word(self, text: str) -> KnownWord | None:
        return self._word_by_text.get(text.lower())

    def word_sounding(self, phones: list[str]) -> KnownWord | None:
        return self._word_by_phones.get(tuple(phones))

    def pairs_in(self, category_id: str) -> tuple[MinimalPair, ...]:
        return tuple(p for p in self.pairs if p.category == category_id)


def _read[ModelT: _Strict](path: Path, model: type[ModelT]) -> list[ModelT]:
    try:
        raw = json.loads(path.read_text("utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ContentError(f"{path.name}: cannot be read ({error})") from None
    if not isinstance(raw, list):
        raise ContentError(f"{path.name}: must be a list")
    items: list[ModelT] = []
    for position, entry in enumerate(raw, start=1):
        try:
            items.append(model.model_validate(entry))
        except ValidationError as error:
            first = error.errors(include_input=False, include_url=False)[0]
            where = ".".join(str(part) for part in first["loc"])
            raise ContentError(f"{path.name}: item {position} {where}: {first['msg']}") from None
    return items


def _check_unique(path_name: str, ids: list[str]) -> None:
    seen: set[str] = set()
    for item_id in ids:
        if item_id in seen:
            raise ContentError(f"{path_name}: duplicate id {item_id!r}")
        seen.add(item_id)


def load_content(directory: Path = DATA_DIR) -> PracticeContent:
    categories = _read(directory / "categories.json", PracticeCategory)
    sentences = _read(directory / "sentences.json", PracticeSentence)
    pairs = _read(directory / "pairs.json", MinimalPair)
    words = _read(directory / "words.json", KnownWord)
    _check_unique("words.json", [w.text.lower() for w in words])
    sounds = _read(directory / "sounds.json", Sound)
    _check_unique("sounds.json", [s.id for s in sounds])
    _check_unique("sounds.json", [s.symbol for s in sounds])
    _check_unique("categories.json", [c.id for c in categories])
    _check_unique("categories.json", [str(c.order) for c in categories])
    _check_unique("sentences.json", [s.id for s in sentences])
    _check_unique("pairs.json", [p.id for p in pairs])
    known = {c.id for c in categories}
    for sentence in sentences:
        if sentence.category not in known:
            raise ContentError(
                f"sentences.json: {sentence.id!r} uses the unknown category {sentence.category!r}"
            )
    for pair in pairs:
        if pair.category not in known:
            raise ContentError(
                f"pairs.json: {pair.id!r} uses the unknown category {pair.category!r}"
            )
    content = PracticeContent(categories, sentences, pairs, words, sounds)
    for sound in sounds:
        if sound.groupId is not None and sound.groupId not in known:
            raise ContentError(f"sounds.json: {sound.id!r} uses the unknown category")
        for example in sound.examples:
            heard = content.word(example)
            if heard is None or sound.symbol not in heard.phones:
                raise ContentError(
                    f"sounds.json: {sound.id!r} example {example!r} does not have that sound"
                )
    return content
