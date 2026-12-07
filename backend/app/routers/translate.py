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
from app.translate_rules import BATCH, LANGUAGES, TranslationCache, build_prompt, parse_translations

router = APIRouter(prefix="/api/v1/itineraries", tags=["itineraries"])
cache = TranslationCache()


class TranslateRequest(BaseModel):
    language: str = Field(pattern="^(" + "|".join(LANGUAGES) + ")$")


class TranslateResponse(BaseModel):
    language: str
    items: dict[int, str]  # stop id -> its description in `language`


@router.post("/{itinerary_id}/translate", response_model=TranslateResponse)
def translate_itinerary(
    itinerary_id: int,
    data: TranslateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    itinerary, _ = get_my_itinerary(db, user, itinerary_id)  # 404 unless it is the user's own
    stops = db.scalars(select(ItineraryItem).where(ItineraryItem.itinerary_id == itinerary.id))
    texts = {s.id: s.activity for s in stops if s.activity and s.activity.strip()}

    out: dict[int, str] = {}
    missing: dict[int, str] = {}
    for item_id, text in texts.items():
        hit = cache.get(data.language, text)
        if hit is None:
            missing[item_id] = text
        else:
            out[item_id] = hit

    pending = list(missing.items())
    for start in range(0, len(pending), BATCH):
        batch = dict(pending[start:start + BATCH])
        try:
            got = ask_json(build_prompt(batch, data.language), lambda raw: parse_translations(raw, set(batch)))
        except AssistantUnavailable:
            raise HTTPException(status_code=503, detail="Translation isn't available right now. Try again later.")
        for item_id, translation in got.items():
            cache.put(data.language, batch[item_id], translation)
            out[item_id] = translation

    return TranslateResponse(language=data.language, items=out)
