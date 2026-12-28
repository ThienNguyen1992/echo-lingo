"""GET /practice/categories, /sentences, /pairs and /sounds: the practice content."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel

from pronunciation_svc.errors import category_not_found
from pronunciation_svc.practice.content import (
    MinimalPair,
    PracticeCategory,
    PracticeSentence,
    Sound,
)
from pronunciation_svc.services import Services, get_services

router = APIRouter(prefix="/practice")

_CACHE = "private, max-age=3600"


class CategoriesOut(BaseModel):
    items: list[PracticeCategory]


class SentencesOut(BaseModel):
    category: str | None
    items: list[PracticeSentence]


class PairsOut(BaseModel):
    items: list[MinimalPair]


class SoundsOut(BaseModel):
    items: list[Sound]


@router.get("/categories", response_model=CategoriesOut, summary="Sound groups, in display order")
async def list_categories(
    response: Response, services: Annotated[Services, Depends(get_services)]
) -> CategoriesOut:
    response.headers["Cache-Control"] = _CACHE
    return CategoriesOut(items=list(services.content.categories))


@router.get(
    "/sentences",
    response_model=SentencesOut,
    responses={404: {"description": "CATEGORY_NOT_FOUND"}},
    summary="Practice sentences, of one sound group or of every group",
)
async def list_sentences(
    response: Response,
    services: Annotated[Services, Depends(get_services)],
    category: Annotated[str | None, Query(min_length=1, max_length=40)] = None,
) -> SentencesOut:
    if category is None:
        items = list(services.content.sentences)
    elif services.content.category(category) is None:
        raise category_not_found()
    else:
        items = list(services.content.sentences_in(category))
    response.headers["Cache-Control"] = _CACHE
    return SentencesOut(category=category, items=items)


@router.get(
    "/pairs",
    response_model=PairsOut,
    responses={404: {"description": "CATEGORY_NOT_FOUND"}},
    summary='Minimal pairs for "Hear and choose", of one group or of every group',
)
async def list_pairs(
    response: Response,
    services: Annotated[Services, Depends(get_services)],
    category: Annotated[str | None, Query(min_length=1, max_length=40)] = None,
) -> PairsOut:
    if category is None:
        items = list(services.content.pairs)
    elif services.content.category(category) is None:
        raise category_not_found()
    else:
        items = list(services.content.pairs_in(category))
    response.headers["Cache-Control"] = _CACHE
    return PairsOut(items=items)


@router.get("/sounds", response_model=SoundsOut, summary="The 45 sounds of the chart")
async def list_sounds(
    response: Response, services: Annotated[Services, Depends(get_services)]
) -> SoundsOut:
    response.headers["Cache-Control"] = _CACHE
    return SoundsOut(items=list(services.content.sounds))
