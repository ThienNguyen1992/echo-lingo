#!/bin/sh
# Runs on every start of a Codespace: writes .env once, then the Codespace's online address.
set -e
if [ ! -f .env ]; then
  if [ -n "$GEMINI_API_KEY" ]; then
    printf '%s\n' LLM_PROVIDER=gemini LLM_MODEL_CHAT=gemini-3.5-flash-lite \
      LLM_MODEL_ANALYSIS=gemini-3.1-flash-lite > .env
  fi
  # Fills every other key from .env.example and generates the signing keys.
  node scripts/env-local.mjs
fi

[ -n "$CODESPACE_NAME" ] || exit 0
url="https://$CODESPACE_NAME-8080.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
sed -i -E '/^(COMPOSE_FILE|PUBLIC_URL|NEXT_PUBLIC_API_URL|WEB_ORIGIN|GOOGLE_REDIRECT_URI|RATE_LIMIT_PER_MINUTE)=/d' .env
# Everyone behind the proxy shares one rate limit, hence the higher number.
printf '\n%s\n' COMPOSE_FILE=compose.yml:.devcontainer/compose.yml "PUBLIC_URL=$url" \
  "NEXT_PUBLIC_API_URL=$url" "WEB_ORIGIN=$url" "GOOGLE_REDIRECT_URI=$url/api/auth/google/callback" \
  RATE_LIMIT_PER_MINUTE=600 >> .env
echo "Web: $url"
