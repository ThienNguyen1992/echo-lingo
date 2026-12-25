"""The committed OpenAPI snapshot matches the service (T016, Principle II: contract first).

`packages/contracts/generated/pronunciation-svc.openapi.json` feeds the TypeScript types. When this
test fails the API changed: run `npm run gen:openapi -w packages/contracts` and commit the result.
"""

import json
from pathlib import Path

from pronunciation_svc.main import create_app
from pronunciation_svc.settings import PronunciationSettings

SNAPSHOT = Path(__file__).parents[3] / "packages/contracts/generated/pronunciation-svc.openapi.json"


def test_the_snapshot_is_up_to_date() -> None:
    settings = PronunciationSettings(RABBITMQ_URL="amqp://openapi:export@localhost:5672")
    current = json.loads(json.dumps(create_app(settings).openapi()))
    assert json.loads(SNAPSHOT.read_text("utf8")) == current, (
        "pronunciation-svc's API changed: run `npm run gen:openapi -w packages/contracts`"
    )
