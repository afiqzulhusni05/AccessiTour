"""POST /api/v1/itineraries/{id}/translate: an itinerary's stop descriptions in another language.

Descriptions are written once, in one language (an AI draft, a meal suggestion, or typed by a person), and both
the tourist and the guide read them. This lets each of them read them in their own language. Nothing is saved:
the stops keep their original text."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import ItineraryItem, User
from app.routers.itineraries import get_my_itinerary
from app.services.assistant_ai import AssistantUnavailable, ask_json
from app.translate_rules import BATCH, LANGUAGES, Job, TranslationCache, build_name_prompt, build_prompt, parse_translations, run_parallel

router = APIRouter(prefix="/api/v1/itineraries", tags=["itineraries"])
cache = TranslationCache()


class TranslateRequest(BaseModel):
    language: str = Field(pattern="^(" + "|".join(LANGUAGES) + ")$")


class TranslateResponse(BaseModel):
    language: str
    items: dict[int, str]  # stop id -> its description in `language`
    names: dict[int, str] = {}  # stop id -> the place's name as readers of `language` know it (e.g. 경복궁)


@router.post("/{itinerary_id}/translate", response_model=TranslateResponse)
def translate_itinerary(
    itinerary_id: int,
    data: TranslateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    itinerary, _ = get_my_itinerary(db, user, itinerary_id)  # 404 unless it is the user's own
    stops = list(db.scalars(select(ItineraryItem).where(ItineraryItem.itinerary_id == itinerary.id)))
    texts = {s.id: s.activity for s in stops if s.activity and s.activity.strip()}
    names = {s.id: s.place_name for s in stops if s.place_name and s.place_name.strip()}
    # descriptions and names (names have their own instructions and cache entries): what the cache already
    # has, and the AI requests for the rest, which all run at the same time
    kinds = {"items": (texts, data.language, build_prompt), "names": (names, "name2:" + data.language, build_name_prompt)}
    found: dict[str, dict[int, str]] = {"items": {}, "names": {}}
    jobs: list[Job] = []
    for kind, (source, cache_lang, prompt) in kinds.items():
        missing = {}
        for item_id, text in source.items():
            hit = cache.get(cache_lang, text)
            if hit is None:
                missing[item_id] = text
            else:
                found[kind][item_id] = hit
        pending = list(missing.items())
        for start in range(0, len(pending), BATCH):
            batch = dict(pending[start:start + BATCH])
            jobs.append((kind, prompt(batch, data.language), set(batch)))

    def ask(prompt: str, ids: set[int]) -> dict[int, str]:
        return ask_json(prompt, lambda raw: parse_translations(raw, ids))

    try:
        answers = run_parallel(jobs, ask)
    except AssistantUnavailable:
        raise HTTPException(status_code=503, detail="Translation isn't available right now. Try again later.")
    for kind, got in answers.items():
        source, cache_lang, _ = kinds[kind]
        for item_id, translation in got.items():
            cache.put(cache_lang, source[item_id], translation)
            found[kind][item_id] = translation
    return TranslateResponse(language=data.language, items=found["items"], names=found["names"])
