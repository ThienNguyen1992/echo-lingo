"""Fail-fast settings for Python services (FR-010, data-model.md ConfigSetting).

Settings come from the environment only. An empty value counts as "not set": a required key
fails, an optional one keeps its default. Any problem prints one JSON log line naming every
failing key (never its value - it may be a secret) and exits with code 1.
"""

import json
import sys
from datetime import UTC, datetime
from typing import Literal

from pydantic import ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

LogLevel = Literal["trace", "debug", "info", "warn", "error", "fatal"]
REQUIRED = "is required but not set"


class ServiceSettings(BaseSettings):
    """Keys every Python service reads; services subclass it with their own keys."""

    model_config = SettingsConfigDict(case_sensitive=True, env_ignore_empty=True, extra="ignore")

    LOG_LEVEL: LogLevel = "info"


def _problem(error: dict) -> str:
    if error["type"] == "missing":
        return REQUIRED
    # pydantic messages describe the expected type and never include the value.
    message: str = error["msg"]
    # "Input should be…" → "input should be…", but keep acronyms ("URL scheme…").
    if message[1:2].islower():
        message = message[0].lower() + message[1:]
    return f"is invalid: {message}"


def load_settings[SettingsT: ServiceSettings](cls: type[SettingsT], service: str) -> SettingsT:
    try:
        return cls()
    except ValidationError as exc:
        problems: dict[str, str] = {}
        for error in exc.errors(include_input=False, include_url=False):
            key = str(error["loc"][0]) if error["loc"] else "?"
            problems.setdefault(key, _problem(error))
        errors = [{"key": key, "problem": problem} for key, problem in problems.items()]
        summary = " · ".join(f"{e['key']} {e['problem']}" for e in errors)
        line = {
            "time": datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "level": "fatal",
            "service": service,
            "msg": f"Invalid configuration for {service} (see .env.example): {summary}",
            "errors": errors,
        }
        print(json.dumps(line), file=sys.stderr, flush=True)
        raise SystemExit(1) from None
