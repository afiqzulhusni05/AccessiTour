"""AccessiTour Assistant: answers a traveller's question (typed, spoken or with a photo)
from their own trip and nearby public data, in English, Malay or Korean.

Emergencies skip the AI: the app is told to open SOS at once.
The traveller's emergency card and medical notes are never sent to the AI.
"""

import datetime as dt
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.assistant_rules import (
    ACCESS_WORDS, FOOD_WORDS, MEDICAL_WORDS, SOS_PHRASE, SOS_PHRASE_MEANING, SOS_REPLY, ImageError, asks_about,
    build_prompt, build_translate_prompt, decode_image, is_emergency, parse_translation,
)
from app.config import settings
from app.database import get_db
from app.deps import get_current_user
from app.enums import MobilityLevel
from app.models import ItineraryItem, Tourist, User
from app.routers.itineraries import get_my_itinerary
from app.routers.places import avoids_pork, nearby_restrooms
from app.schemas.assistant import AssistantChatIn, AssistantChatOut, PlaceCard, TranslateIn, TranslateOut
from app.services.assistant_ai import AssistantUnavailable, ask, ask_json
from app.services.emergency import EmergencyServiceError, fetch_nearby_hospitals
from app.services.tourapi import TourApiError, fetch_nearby_restaurants

router = APIRouter(prefix="/api/v1/assistant", tags=["assistant"])

KOREA = ZoneInfo("Asia/Seoul")
BUSY_REPLY = {
    "en": "The assistant is busy right now. Please try again in a minute. In an emergency, call 119.",
    "ms": "Pembantu sedang sibuk. Sila cuba lagi sebentar lagi. Dalam kecemasan, hubungi 119.",
    "ko": "지금은 도우미가 바빠요. 잠시 후 다시 시도해 주세요. 응급 상황에는 119에 전화하세요.",
}


def upcoming_stops(db: Session, user: User, itinerary_id: int) -> list[ItineraryItem]:
    """The trip's stops from today on, not yet visited or skipped (all stops if none are left)."""
    itinerary, _ = get_my_itinerary(db, user, itinerary_id)  # 404 unless it's this user's trip
    items = db.scalars(
        select(ItineraryItem).where(ItineraryItem.itinerary_id == itinerary.id)
        .order_by(ItineraryItem.date, ItineraryItem.start_time)
    ).all()
    today = dt.datetime.now(KOREA).date()
    left = [i for i in items if i.date >= today and i.progress not in ("VISITED", "SKIPPED")]
    return (left or list(items))[:6]


def hospital_cards(lat: float, lng: float) -> list[PlaceCard]:
    if not settings.data_go_kr_key:
        return []
    try:
        found = fetch_nearby_hospitals(settings.data_go_kr_key, lat, lng, 3)
    except EmergencyServiceError:
        return []
    return [PlaceCard(kind="hospital", name=h["name"], distance_m=h["distance_m"], latitude=h["latitude"],
                      longitude=h["longitude"], detail=h["kind"], phone=h["phone"]) for h in found]


@router.post("/chat", response_model=AssistantChatOut)
def chat(data: AssistantChatIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    image = None
    if data.image_base64:
        try:
            image = decode_image(data.image_base64)
        except ImageError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    stops = upcoming_stops(db, user, data.itinerary_id) if data.itinerary_id is not None else []

    # Where "near me" is: the phone's location, else the next stop with a map position.
    lat, lng, where = data.lat, data.lng, "the traveller's location"
    if lat is None or lng is None:
        placed = next((s for s in stops if s.latitude is not None and s.longitude is not None), None)
        lat, lng = (placed.latitude, placed.longitude) if placed else (None, None)
        where = f"near the stop {placed.place_name}" if placed else None

    if is_emergency(data.message):
        cards = hospital_cards(lat, lng) if lat is not None else []
        db.rollback()
        return AssistantChatOut(reply=SOS_REPLY[data.language], korean_phrase=SOS_PHRASE, action="sos", places=cards)

    tourist = db.scalar(select(Tourist).where(Tourist.user_id == user.id))
    mobility = tourist.mobility_level if tourist else MobilityLevel.NORMAL
    facts: dict = {
        # Only travel needs; the emergency card and medical notes are never sent.
        "traveller_needs": {"mobility": mobility.value, "food_needs": list(tourist.dietary) if tourist else []},
        "today_in_korea": dt.datetime.now(KOREA).strftime("%Y-%m-%d %H:%M"),
        "upcoming_stops": [
            {"date": s.date, "time": f"{s.start_time:%H:%M}-{s.end_time:%H:%M}", "place": s.place_name,
             "activity": s.activity, "progress": s.progress}
            for s in stops
        ],
    }
    cards: list[PlaceCard] = []

    if lat is not None:
        facts["nearby_places_are"] = where
        # Accessible restrooms only for travellers who need them, or who ask for them.
        accessible = mobility != MobilityLevel.NORMAL or asks_about(data.message, ACCESS_WORDS)
        restrooms = nearby_restrooms(lat=lat, lng=lng, radius_m=1000, limit=3,
                                     accessible_only=accessible, _=user, db=db)
        facts["nearby_restrooms"] = [
            {"name": r.address_en or r.name, "distance_m": r.distance_m, "accessible_toilets": r.accessible_toilets,
             "opening_hours": r.opening_hours} for r in restrooms
        ]
        cards += [PlaceCard(kind="restroom", name=r.name, distance_m=r.distance_m, latitude=r.latitude,
                            longitude=r.longitude, detail=r.address_en or r.address) for r in restrooms]

        if settings.data_go_kr_key and asks_about(data.message, FOOD_WORDS):
            no_pork = avoids_pork(db, user)
            try:
                food = fetch_nearby_restaurants(settings.data_go_kr_key, lat, lng, 2000, 5, exclude_pork=no_pork)
            except TourApiError:
                food = []
            facts["nearby_restaurants"] = [
                {"name": r["name"], "cuisine": r["cuisine"], "distance_m": r["distance_m"]} for r in food
            ]
            if no_pork:
                facts["restaurant_note"] = ("Places whose name shows pork were left out. "
                                            "No halal certification information is available.")
            cards += [PlaceCard(kind="restaurant", name=r["name"], distance_m=r["distance_m"], latitude=r["latitude"],
                                longitude=r["longitude"], detail=r["cuisine"]) for r in food]

        if asks_about(data.message, MEDICAL_WORDS):
            hospitals = hospital_cards(lat, lng)
            facts["nearby_emergency_hospitals"] = [
                {"name": h.name, "distance_m": h.distance_m, "phone": h.phone} for h in hospitals
            ]
            cards += hospitals

    # End the read transaction before the slow AI call (Neon closes connections left idle in one).
    db.rollback()

    prompt = build_prompt(data.message, data.language, facts, [t.model_dump() for t in data.history])
    try:
        answer = ask(prompt, image)
    except AssistantUnavailable:
        return AssistantChatOut(reply=BUSY_REPLY[data.language], places=cards)
    return AssistantChatOut(reply=answer.reply, korean_phrase=answer.korean_phrase, places=cards)


@router.post("/translate", response_model=TranslateOut)
def translate(data: TranslateIn, _: User = Depends(get_current_user)):
    """The traveller's sentence in polite Korean, with its meaning back in their language to check.
    A sentence that sounds like an emergency gets the fixed SOS sentence, without the AI."""
    if is_emergency(data.text):
        return TranslateOut(korean=SOS_PHRASE, meaning=SOS_PHRASE_MEANING[data.language], action="sos")
    try:
        found = ask_json(build_translate_prompt(data.text, data.language), parse_translation)
    except AssistantUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Translation is busy right now. Try again soon.") from exc
    return TranslateOut(korean=found.korean, meaning=found.meaning)
