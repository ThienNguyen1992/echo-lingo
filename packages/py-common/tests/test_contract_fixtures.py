"""US5: the event fixtures of packages/contracts must pass or fail here exactly as in Vitest.

Checked twice: with the pydantic mirrors (py_common.contracts) and with the JSON Schema files
generated from zod (`npm run contracts:gen`).
"""

import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker
from pydantic import ValidationError

from py_common.contracts import EVENT_TYPES, parse_event

CONTRACTS = Path(__file__).resolve().parents[3] / "packages" / "contracts"
FIXTURES = CONTRACTS / "fixtures" / "events"
SCHEMAS = CONTRACTS / "schemas" / "events"

VALID = sorted(FIXTURES.glob("*.json"))
INVALID = sorted((FIXTURES / "invalid").glob("*.json"))


def _load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def test_fixtures_cover_every_event_type() -> None:
    assert sorted(path.stem for path in VALID) == sorted(EVENT_TYPES)


@pytest.mark.parametrize("path", VALID, ids=lambda p: p.name)
def test_valid_fixture_parses_with_pydantic(path: Path) -> None:
    assert parse_event(_load(path)).type == path.stem


@pytest.mark.parametrize("path", INVALID, ids=lambda p: p.name)
def test_invalid_fixture_is_rejected_by_pydantic(path: Path) -> None:
    with pytest.raises((ValidationError, ValueError)):
        parse_event(_load(path))


def _validator(event_type: str) -> Draft202012Validator:
    schema_file = SCHEMAS / f"{event_type}.json"
    if not schema_file.exists():
        pytest.skip("JSON Schemas not generated: run `npm run contracts:gen` first")
    return Draft202012Validator(_load(schema_file), format_checker=FormatChecker())


@pytest.mark.parametrize("path", VALID, ids=lambda p: p.name)
def test_valid_fixture_matches_generated_json_schema(path: Path) -> None:
    _validator(path.stem).validate(_load(path))


@pytest.mark.parametrize("path", INVALID, ids=lambda p: p.name)
def test_invalid_fixture_fails_generated_json_schema(path: Path) -> None:
    data = _load(path)
    event_type = data.get("type", "")
    if event_type not in EVENT_TYPES:
        return  # an unknown type has no schema: rejected by the type check above
    assert not _validator(event_type).is_valid(data)


def test_a_python_built_pronunciation_event_matches_the_shared_fixture() -> None:
    """The envelope pronunciation-svc publishes has the fixture's shape and passes its schema."""
    from py_common.contracts import create_envelope

    fixture = _load(FIXTURES / "pronunciation.assessed.json")
    built = create_envelope(
        "pronunciation.assessed", fixture["payload"], request_id=fixture["requestId"]
    ).model_dump(mode="json")
    assert set(built) == set(fixture)
    assert built["type"] == fixture["type"] and built["version"] == fixture["version"]
    assert built["payload"] == fixture["payload"]
    assert parse_event(built).type == "pronunciation.assessed"
    _validator("pronunciation.assessed").validate(built)
