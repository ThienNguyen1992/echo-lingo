"""POST /embeddings (feature 016): texts in, vectors out. Internal: no gateway route."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from speech_svc.embed.engine import DIMENSIONS
from speech_svc.errors import text_model_unavailable
from speech_svc.services import Services, get_services, run_blocking

router = APIRouter()

TIMEOUT_SEC = 10.0


class EmbeddingsIn(BaseModel):
    texts: list[Annotated[str, Field(min_length=1, max_length=1_000)]] = Field(
        min_length=1, max_length=32
    )


class EmbeddingsOut(BaseModel):
    vectors: list[list[float]]
    dimensions: int


ERRORS = {
    422: {"description": "VALIDATION_FAILED: no text, more than 32, or one empty or too long"},
    503: {"description": "UPSTREAM_UNAVAILABLE: loading, or the text model could not be loaded"},
    504: {"description": "UPSTREAM_TIMEOUT: it took longer than the limit"},
}


@router.post(
    "/embeddings", response_model=EmbeddingsOut, responses=ERRORS, summary="Texts to vectors"
)
async def text_to_vectors(
    body: EmbeddingsIn, services: Annotated[Services, Depends(get_services)]
) -> EmbeddingsOut:
    engine = services.embedder
    if engine is None:
        raise text_model_unavailable()
    vectors = await run_blocking(engine.embed, body.texts, timeout=TIMEOUT_SEC, what="Embedding")
    return EmbeddingsOut(vectors=vectors, dimensions=DIMENSIONS)
