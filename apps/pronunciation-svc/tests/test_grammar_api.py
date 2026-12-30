"""POST /assess/grammar with a scripted model."""


class ScriptedModel:
    def repaired(self, text: str, keep_bonus: float) -> str:
        return text.replace("go", "went") if keep_bonus < 0.5 else text


def test_the_text_comes_back_repaired_twice(make_client, capsys) -> None:
    with make_client(grammar=ScriptedModel()) as client:
        res = client.post("/assess/grammar", json={"text": "Yesterday I go home."})
    assert (res.status_code, res.json()) == (
        200,
        {"possible": "Yesterday I went home.", "certain": "Yesterday I go home."},
    )
    logged = capsys.readouterr()
    assert "Yesterday" not in logged.out + logged.err


def test_a_right_text_is_read_once(make_client) -> None:
    runs = []

    class Agreeing:
        def repaired(self, text: str, keep_bonus: float) -> str:
            runs.append(keep_bonus)
            return text

    with make_client(grammar=Agreeing()) as client:
        res = client.post("/assess/grammar", json={"text": "I went home."})
    assert res.json() == {"possible": "I went home.", "certain": "I went home."}
    assert len(runs) == 1


def test_without_the_model_there_is_no_opinion(client) -> None:
    res = client.post("/assess/grammar", json={"text": "Yesterday I go home."})
    assert (res.status_code, res.json()) == (200, {"possible": None, "certain": None})


def test_a_folder_without_the_files_does_not_stop_the_service(make_client, tmp_path) -> None:
    with make_client(GRAMMAR_MODEL_DIR=str(tmp_path)) as client:
        res = client.post("/assess/grammar", json={"text": "Yesterday I go home."})
    assert res.json() == {"possible": None, "certain": None}


def test_a_text_that_is_empty_or_too_long_is_refused(client) -> None:
    for text in ("", "a" * 2001):
        assert client.post("/assess/grammar", json={"text": text}).status_code == 422
