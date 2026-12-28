"""GET /practice/categories, /practice/sentences and /practice/sounds (T025, T028)."""

import pytest


def test_categories_come_back_in_display_order_with_the_card_fields(client) -> None:
    res = client.get("/practice/categories")
    assert res.status_code == 200
    assert res.headers["cache-control"] == "private, max-age=3600"
    items = res.json()["items"]
    assert [c["id"] for c in items][:2] == ["final-consonants", "th-sounds"]
    first = items[0]
    assert set(first) == {
        "id",
        "nameVi",
        "descriptionVi",
        "exampleSound",
        "tipVi",
        "mouthVi",
        "illustration",
        "order",
    }
    assert [c["order"] for c in items] == sorted(c["order"] for c in items)


@pytest.mark.parametrize("category", ["final-consonants", "th-sounds"])
def test_a_group_has_five_to_eight_sentences_with_ipa_for_every_word(client, category) -> None:
    res = client.get("/practice/sentences", params={"category": category})
    assert res.status_code == 200
    body = res.json()
    assert body["category"] == category
    assert 5 <= len(body["items"]) <= 8
    for sentence in body["items"]:
        assert sentence["category"] == category
        assert sentence["id"].startswith(f"{category}-")
        assert all(word["ipa"] for word in sentence["words"])
        assert any(word["focus"] for word in sentence["words"])


def test_a_group_with_a_train_of_sentences_has_unique_ids(client) -> None:
    ids = [
        s["id"]
        for category in ("final-consonants", "th-sounds")
        for s in client.get("/practice/sentences", params={"category": category}).json()["items"]
    ]
    assert len(ids) == len(set(ids))


def test_an_unknown_group_is_404(client) -> None:
    res = client.get("/practice/sentences", params={"category": "nope"})
    assert (res.status_code, res.json()["code"]) == (404, "CATEGORY_NOT_FOUND")


def test_without_a_group_every_sentence_is_listed_with_its_sounds(client) -> None:
    body = client.get("/practice/sentences").json()
    assert body["category"] is None
    assert len({s["category"] for s in body["items"]}) >= 8
    assert all(s["phones"] for s in body["items"])


def test_the_sound_chart_is_served_whole(client) -> None:
    res = client.get("/practice/sounds")
    assert res.status_code == 200
    assert res.headers["cache-control"] == "private, max-age=3600"
    items = res.json()["items"]
    assert len(items) == 45
    assert set(items[0]) == {"id", "symbol", "kind", "examples", "howVi", "vnTrapVi", "groupId"}


def test_content_is_not_served_before_the_engine_is_ready(settings) -> None:
    from fastapi.testclient import TestClient

    from pronunciation_svc.main import create_app

    client = TestClient(create_app(settings))  # lifespan not started: nothing is ready yet
    res = client.get("/practice/categories")
    assert (res.status_code, res.json()["code"]) == (503, "UPSTREAM_UNAVAILABLE")
