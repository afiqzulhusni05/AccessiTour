"""Rules for the AccessiTour Assistant that need no AI and no database:
spotting emergencies, working out what the traveller is asking about, reading
an attached photo, building the prompt and reading the AI's answer.

Kept free of settings and network calls so it can be tested on its own.
"""

import base64
import binascii
import json
import re

from pydantic import BaseModel, ValidationError

# ---------- emergencies: answered at once, without the AI

# Lower-case words in English, Malay and Korean that mean "I need help now". Everyday phrases such as
# "help me" are left out on purpose: "help me find food" must not open SOS.
EMERGENCY_WORDS = (
    "emergency", "ambulance", "call 119", "heart attack", "can't breathe", "cannot breathe",
    "not breathing", "unconscious", "fainted", "bleeding", "seizure", "stroke", "fell down",
    "badly hurt",
    "kecemasan", "ambulans", "tak boleh bernafas", "tidak boleh bernafas", "pengsan",
    "berdarah", "sawan", "strok", "jatuh", "cedera teruk",
    "응급", "구급차", "숨을 못", "의식이 없", "쓰러", "피가",
)


def is_emergency(message: str) -> bool:
    """True when the message reads like an emergency, so the app shows SOS straight away."""
    text = message.lower()
    return any(word in text for word in EMERGENCY_WORDS)


SOS_REPLY = {
    "en": "This sounds like an emergency. Call 119 now for an ambulance. "
          "The nearest emergency hospitals are listed below.",
    "ms": "Ini kedengaran seperti kecemasan. Hubungi 119 sekarang untuk ambulans. "
          "Hospital kecemasan terdekat disenaraikan di bawah.",
    "ko": "응급 상황인 것 같아요. 지금 바로 119에 전화하세요. 가까운 응급의료기관은 아래에 있어요.",
}
SOS_PHRASE = "응급 상황입니다. 119에 전화해 주세요."  # "It's an emergency. Please call 119."

# ---------- what the question is about: decides which data we look up

FOOD_WORDS = (
    "eat", "food", "restaurant", "lunch", "dinner", "breakfast", "halal", "hungry", "cafe", "meal",
    "makan", "makanan", "restoran", "halal", "lapar", "sarapan",
    "먹", "식당", "음식", "점심", "저녁", "할랄", "카페",
)
MEDICAL_WORDS = (
    "hospital", "doctor", "clinic", "sick", "ill", "pain", "injur", "medicine", "pharmacy",
    "hospital", "doktor", "klinik", "sakit", "ubat", "farmasi",
    "병원", "의사", "아프", "약국", "다쳤",
)

ACCESS_WORDS = (
    "accessible", "wheelchair", "disab", "step-free", "step free", "elevator", "lift", "ramp",
    "oku", "kerusi roda", "lif", "tanjakan",
    "장애인", "휠체어", "엘리베이터", "경사로",
)


def asks_about(message: str, words: tuple[str, ...]) -> bool:
    text = message.lower()
    return any(word in text for word in words)


# ---------- an attached photo

MAX_IMAGE_BYTES = 4 * 1024 * 1024
IMAGE_SIGNATURES = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
)


class ImageError(ValueError):
    """The attached photo can't be used."""


def decode_image(data: str) -> tuple[bytes, str]:
    """A base64 photo (optionally a data: URL) → its bytes and type. JPEG, PNG or WebP, at most 4 MB."""
    if data.startswith("data:"):
        data = data.split(",", 1)[-1]
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ImageError("The photo could not be read.") from exc
    if len(raw) > MAX_IMAGE_BYTES:
        raise ImageError("The photo is too large. Use one under 4 MB.")
    for signature, mime in IMAGE_SIGNATURES:
        if raw.startswith(signature):
            return raw, mime
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return raw, "image/webp"
    raise ImageError("Only JPEG, PNG or WebP photos can be used.")


# ---------- the prompt

LANGUAGE_NAMES = {"en": "English", "ms": "Malay (Bahasa Melayu)", "ko": "Korean"}

RULES = """You are the AccessiTour Assistant, helping a foreign tourist travel in Korea with access needs.

Rules:
- Answer in {language}. Be short: at most 5 sentences or 5 bullet points.
- Use the FACTS below for anything about this traveller's trip and nearby places. If the facts don't
  cover it, say you don't know and suggest asking their guide. Never invent places, distances,
  opening hours or phone numbers.
- Never say a place is step-free, wheelchair accessible or halal unless the facts say so.
  For photos of food or menus, you may point out dishes that look like they contain pork or alcohol,
  but always add that this is a hint, not halal certification.
- No medical advice. For anything urgent, tell them to call 119.
- When the traveller needs to say something to a Korean speaker (taxi driver, staff, passer-by),
  put that sentence in polite Korean in "korean_phrase". Otherwise use null.

Reply with JSON only: {{"reply": "...", "korean_phrase": "... or null"}}
"""


def build_prompt(message: str, language: str, facts: dict, history: list[dict]) -> str:
    """Everything the AI sees. `facts` holds only what this traveller's question needs."""
    parts = [RULES.format(language=LANGUAGE_NAMES.get(language, "English"))]
    parts.append("FACTS:\n" + json.dumps(facts, ensure_ascii=False, indent=1, default=str))
    if history:
        lines = [f"{turn['role']}: {turn['content']}" for turn in history[-6:]]
        parts.append("EARLIER IN THIS CHAT:\n" + "\n".join(lines))
    parts.append(f"TRAVELLER: {message}")
    return "\n\n".join(parts)


# ---------- the AI's answer

class AssistantAnswer(BaseModel):
    reply: str
    korean_phrase: str | None = None


def json_part(text: str) -> str:
    """The JSON object in an AI answer, without code fences or text around it."""
    cleaned = text.strip()
    fenced = re.search(r"```(?:json)?\s*(.*?)```", cleaned, re.S)
    if fenced:
        cleaned = fenced.group(1).strip()
    if not cleaned.startswith("{"):
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if start != -1 and end > start:
            cleaned = cleaned[start:end + 1]
    return cleaned


def parse_answer(text: str) -> AssistantAnswer:
    """Read the AI's JSON answer, tolerating code fences or text around it."""
    try:
        answer = AssistantAnswer.model_validate_json(json_part(text))
    except ValidationError as exc:
        raise ValueError("The assistant's answer could not be read.") from exc
    phrase = (answer.korean_phrase or "").strip()
    answer.korean_phrase = phrase if phrase and phrase.lower() != "null" else None
    return answer


# ---------- "Translate my sentence into Korean" (Quick help)

# What SOS_PHRASE means, shown under it so the traveller knows what they are showing.
SOS_PHRASE_MEANING = {
    "en": "It's an emergency. Please call 119.",
    "ms": "Ini kecemasan. Sila hubungi 119.",
    "ko": SOS_PHRASE,
}

TRANSLATE_RULES = """Translate the traveller's sentence into natural, polite Korean (해요체 or 합쇼체)
that they can show to a Korean speaker: a taxi driver, shop or restaurant staff, or a passer-by.

Rules:
- Translate only. Do not answer the sentence, add advice or add anything that isn't in it.
- Keep names of places as they are, adding the usual Korean name if you know it.
- Then translate your Korean back into {language}, word for word in meaning, so the traveller
  can check it says what they meant.

Reply with JSON only: {{"korean": "...", "meaning": "..."}}

TRAVELLER'S SENTENCE:
{text}
"""


def build_translate_prompt(text: str, language: str) -> str:
    return TRANSLATE_RULES.format(language=LANGUAGE_NAMES.get(language, "English"), text=text.strip())


class Translation(BaseModel):
    korean: str
    meaning: str


def parse_translation(text: str) -> Translation:
    try:
        found = Translation.model_validate_json(json_part(text))
    except ValidationError as exc:
        raise ValueError("The translation could not be read.") from exc
    if not found.korean.strip():
        raise ValueError("The translation is empty.")
    return Translation(korean=found.korean.strip(), meaning=found.meaning.strip())
