from typing import Literal

from pydantic import BaseModel, Field


class ChatTurn(BaseModel):
    role: Literal["traveller", "assistant"]
    content: str = Field(max_length=2000)


class AssistantChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    language: Literal["en", "ms", "ko"] = "en"
    # The trip the traveller is looking at, so "my next stop" means something.
    itinerary_id: int | None = None
    # The phone's location; without it, the next stop that has a map position is used.
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    # A photo (menu, sign, entrance), base64 or a data: URL; JPEG, PNG or WebP up to 4 MB.
    image_base64: str | None = Field(default=None, max_length=6_000_000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=10)


class PlaceCard(BaseModel):
    kind: Literal["restroom", "restaurant", "hospital"]
    name: str
    distance_m: int | None
    latitude: float
    longitude: float
    detail: str | None = None
    phone: str | None = None


class AssistantChatOut(BaseModel):
    reply: str
    # A sentence in Korean to show or read aloud to a Korean speaker (taxi driver, staff).
    korean_phrase: str | None = None
    # "sos": the app should open its emergency screen straight away.
    action: Literal["sos"] | None = None
    # The places the answer is based on, for the app to show as cards or on the map.
    places: list[PlaceCard] = []


class TranslateIn(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    language: Literal["en", "ms", "ko"] = "en"  # the traveller's language, for the meaning line


class TranslateOut(BaseModel):
    korean: str
    # The Korean put back into the traveller's language, so they can check it before showing it.
    meaning: str
    # "sos": the sentence sounds like an emergency; the app should open SOS too.
    action: Literal["sos"] | None = None
