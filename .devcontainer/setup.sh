#!/bin/sh
# Writes .env on the first start of a Codespace; an existing .env is left as it is.
set -e
[ -f .env ] && exit 0
if [ -n "$GEMINI_API_KEY" ]; then
  printf '%s\n' LLM_PROVIDER=gemini LLM_MODEL_CHAT=gemini-3.5-flash-lite \
    LLM_MODEL_ANALYSIS=gemini-3.1-flash-lite > .env
fi
# Fills every other key from .env.example and generates the signing keys.
node scripts/env-local.mjs
