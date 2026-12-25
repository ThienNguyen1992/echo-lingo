# One image recipe for both Python services (research R11):
#   docker build -f infra/docker/python.Dockerfile --build-arg APP=speech-svc .
# APP is the folder name under apps/ and also the console script that starts the service.
# Heavy ML packages come from the service's own pyproject. EXTRA names one optional dependency group
# to install on top (pronunciation-svc passes `engine`: OpenPronounce and the CPU build of torch).

ARG PYTHON_IMAGE=python:3.12-slim
ARG UV_IMAGE=ghcr.io/astral-sh/uv:0.11.14

FROM ${UV_IMAGE} AS uv

# ---------- build: resolve the locked environment for one workspace member ---------------------
FROM ${PYTHON_IMAGE} AS build
ARG APP
ARG EXTRA=
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv
WORKDIR /repo
RUN test -n "${APP}" || (echo "Build argument APP is required" && exit 1)
# Manifests of every workspace member (uv validates the whole workspace against uv.lock).
COPY pyproject.toml uv.lock ./
COPY packages/py-common/pyproject.toml packages/py-common/
COPY apps/speech-svc/pyproject.toml apps/speech-svc/
COPY apps/pronunciation-svc/pyproject.toml apps/pronunciation-svc/
# Third-party dependencies first: cached until uv.lock changes.
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --package "${APP}" ${EXTRA:+--extra "$EXTRA"} --no-install-workspace
COPY packages/py-common/ packages/py-common/
COPY apps/${APP}/ apps/${APP}/
# Then the workspace packages themselves, installed (not editable) into the venv.
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --package "${APP}" ${EXTRA:+--extra "$EXTRA"} --no-editable

# ---------- runtime --------------------------------------------------------------------------
FROM ${PYTHON_IMAGE} AS runtime
ARG APP
# ffmpeg: audio decoding · espeak-ng: phonemes for pronunciation scoring (features 004/008).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg espeak-ng \
 && rm -rf /var/lib/apt/lists/*
RUN groupadd --system --gid 1000 app \
 && useradd --system --uid 1000 --gid app --home-dir /home/app --create-home app \
 && mkdir -p /models \
 && chown app:app /models
COPY --from=build /opt/venv /opt/venv
ENV APP=${APP} \
    PATH=/opt/venv/bin:${PATH} \
    PYTHONUNBUFFERED=1 \
    MODEL_CACHE_DIR=/models \
    HF_HOME=/models/hf \
    OPENPRONOUNCE_MODELS_DIR=/models/openpronounce
USER app
WORKDIR /home/app
# Model downloads go to the `model-cache` volume mounted at /models (FR-018).
VOLUME ["/models"]
CMD ["sh", "-c", "exec \"$APP\""]
