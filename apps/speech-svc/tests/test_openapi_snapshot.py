"""The committed OpenAPI snapshot matches the service (T016, Principle II: contract first).

`packages/contracts/generated/speech-svc.openapi.json` feeds the TypeScript types the Node services
use. When this test fails the API changed: run `npm run gen:openapi -w packages/contracts` and
commit the regenerated files.
"""

import json
from pathlib import Path

from speech_svc.main import create_app

SNAPSHOT = Path(__file__).parents[3] / "packages/contracts/generated/speech-svc.openapi.json"


def test_the_snapshot_is_up_to_date() -> None:
    current = json.loads(json.dumps(create_app().openapi()))
    assert json.loads(SNAPSHOT.read_text("utf8")) == current, (
        "speech-svc's API changed: run `npm run gen:openapi -w packages/contracts`"
    )
