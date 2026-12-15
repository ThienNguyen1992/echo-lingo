"""GET /practice/pairs (T078, contracts/pronunciation-api.md, spec FR-021)."""

import pytest


def test_every_pair_comes_back_ordered_by_group_then_id_with_the_cache_header(client) -> None:
    res = client.get("/practice/pairs")
    assert res.status_code == 200
    assert res.headers["cache-control"] == "private, max-age=3600"
    items = res.json()["items"]
    assert len(items) >= 20
    assert [(p["category"], p["id"]) for p in items] == sorted(
        (p["category"], p["id"]) for p in items
    )


def test_a_pair_has_both_words_with_ipa_and_meanings_and_nothing_else(client) -> None:
    pair = client.get("/practice/pairs").json()["items"][0]
    assert set(pair) == {"id", "category", "a", "b"}
    for word in (pair["a"], pair["b"]):
        assert set(word) == {"text", "ipa", "meaningVi"}
        assert all(word.values())


@pytest.mark.parametrize("category", ["th-sounds", "vowel-length", "ae-vs-e"])
def test_a_group_lists_only_its_own_pairs_and_at_least_three(client, category) -> None:
    res = client.get("/practice/pairs", params={"category": category})
    assert res.status_code == 200
    items = res.json()["items"]
    assert len(items) >= 3
    assert {p["category"] for p in items} == {category}


def test_a_group_without_pairs_has_an_empty_list(client) -> None:
    res = client.get("/practice/pairs", params={"category": "word-stress"})
    assert (res.status_code, res.json()) == (200, {"items": []})


def test_an_unknown_group_is_404(client) -> None:
    res = client.get("/practice/pairs", params={"category": "nope"})
    assert (res.status_code, res.json()["code"]) == (404, "CATEGORY_NOT_FOUND")


def test_pairs_are_not_served_before_the_engine_is_ready(settings) -> None:
    from fastapi.testclient import TestClient

    from pronunciation_svc.main import create_app

    res = TestClient(create_app(settings)).get("/practice/pairs")
    assert (res.status_code, res.json()["code"]) == (503, "UPSTREAM_UNAVAILABLE")


def test_the_service_keeps_nothing_about_what_was_played_or_answered(client) -> None:
    # There is no route that takes an answer: a pair is only ever read.
    assert client.post("/practice/pairs", json={"pairId": "x", "answered": "a"}).status_code == 405
    assert client.get("/practice/pairs/answers").status_code == 404
