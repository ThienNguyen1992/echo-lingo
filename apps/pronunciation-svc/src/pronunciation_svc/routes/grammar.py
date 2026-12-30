"""POST /assess/grammar: a second opinion on the grammar of a message."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from pronunciation_svc.grammar.suggester import GrammarResult
from pronunciation_svc.services import Services, get_services

router = APIRouter()


class GrammarRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


@router.post(
    "/assess/grammar",
    response_model=GrammarResult,
    responses={503: {"description": "UPSTREAM_UNAVAILABLE: the models are still loading"}},
    summary="A message repaired by a small grammar model, once freely and once carefully",
)
async def assess_grammar(
    body: GrammarRequest, services: Annotated[Services, Depends(get_services)]
) -> GrammarResult:
    """Nothing is kept or logged: the message lives for this request only."""
    return await services.grammar.suggest(body.text)
