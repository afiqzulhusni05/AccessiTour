"""Translating an itinerary's stop descriptions: the prompt, reading the answer, and a small cache.
No database or network here, so it can be tested on its own (tests/test_translate_rules.py)."""

import hashlib
import json
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

LANGUAGES = {
    "en": "English", "ko": "Korean", "ms": "Malay", "ja": "Japanese",
    "zh": "Chinese (Simplified)", "vi": "Vietnamese", "th": "Thai", "id": "Indonesian",
}
BATCH = 40  # descriptions per AI request
CACHE_LIMIT = 5000
MAX_PARALLEL = 4  # AI requests at the same time (descriptions and names, and batches of a long itinerary)


def build_prompt(texts: dict[int, str], language: str) -> str:
    """Ask for each description in `language`, keyed by the same ids, as one JSON object."""
    name = LANGUAGES[language]
    return (
        f"Translate each value of this JSON object into {name}. They are short descriptions of stops in a "
        "travel itinerary in Korea.\n"
        "- Keep the same keys. Return only a JSON object of key -> translation, nothing else.\n"
        "- Keep place names, times, numbers, prices and units as they are; write them as a local reader expects.\n"
        f"- If a value is already in {name}, return it unchanged.\n"
        "- Keep safety and dietary warnings exactly as strong as the original.\n\n"
        + json.dumps({str(k): v for k, v in texts.items()}, ensure_ascii=False)
    )


def build_name_prompt(names: dict[int, str], language: str) -> str:
    """Ask for each place's name as people who read `language` know it, keyed by the same ids, as one JSON object.
    Korean readers get the official Korean name used on Korean maps and signs (Gyeongbokgung Palace -> 경복궁).
    Other readers get the established name in their language, or else the Korean name in Latin letters
    (할랄 부산집 -> Halal Busan Jip): never Hangul, which they can't read."""
    name = LANGUAGES[language]
    if language == "ko":
        rules = (
            "- Use the official or commonly used Korean name exactly as on Korean signs and map apps\n"
            "  (e.g. Gyeongbokgung Palace -> 경복궁), not a word-for-word translation.\n"
            "- If you are not sure of the Korean name, or it is already in Korean, return the value unchanged.\n"
        )
    else:
        rules = (
            f"- Use the established {name} name if there is one (as on signs, maps and guidebooks),\n"
            "  e.g. 경복궁 -> Gyeongbokgung Palace, 국립중앙박물관 -> National Museum of Korea.\n"
            "- Otherwise (most restaurants, cafes and shops) write the Korean name in Latin letters using the\n"
            "  Revised Romanization of Korean, keeping English words as they are, e.g. 할랄 부산집 -> Halal Busan Jip,\n"
            "  더 할랄 가이즈 -> The Halal Guys.\n"
            "- Never answer in Hangul (Korean letters). A name already in Latin letters stays unchanged.\n"
        )
    return (
        f"Give each value of this JSON object (names of places in Korea: sights, museums, restaurants, cafes, shops) "
        f"as it is known to people who read {name}.\n"
        "- Keep the same keys. Return only a JSON object of key -> name, nothing else.\n"
        + rules
        + "- Keep a branch name if there is one. Do not add the city, explanations or brackets.\n\n"
        + json.dumps({str(k): v for k, v in names.items()}, ensure_ascii=False)
    )


def parse_translations(raw: str, wanted: set[int]) -> dict[int, str]:
    """The translations from the AI's answer, for the ids asked about. Raises ValueError if there are none."""
    data = json.loads(raw)
    if isinstance(data, dict) and isinstance(data.get("items"), dict):
        data = data["items"]
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object")
    out: dict[int, str] = {}
    for key, value in data.items():
        try:
            item_id = int(key)
        except (TypeError, ValueError):
            continue
        if item_id in wanted and isinstance(value, str) and value.strip():
            out[item_id] = value.strip()
    if not out:
        raise ValueError("No translations in the answer")
    return out


class TranslationCache:
    """Remembers translations by language and text, so a description is translated once, whoever asks."""

    def __init__(self, limit: int = CACHE_LIMIT):
        self.limit = limit
        self._data: dict[str, str] = {}
        self._lock = threading.Lock()  # requests are answered in parallel

    @staticmethod
    def _key(language: str, text: str) -> str:
        return language + ":" + hashlib.sha1(text.encode("utf-8")).hexdigest()

    def get(self, language: str, text: str) -> str | None:
        with self._lock:
            return self._data.get(self._key(language, text))

    def put(self, language: str, text: str, translation: str) -> None:
        with self._lock:
            if len(self._data) >= self.limit:
                self._data.pop(next(iter(self._data)))  # forget the oldest
            self._data[self._key(language, text)] = translation


# One AI request: (what it is, e.g. "items", the prompt, the ids it covers)
Job = tuple[str, str, set[int]]


def run_parallel(jobs: list[Job], ask: Callable[[str, set[int]], dict[int, str]]) -> dict[str, dict[int, str]]:
    """Answers every job at the same time (up to MAX_PARALLEL) and gathers the results by kind. If any request
    fails, its error is raised once all have finished."""
    out: dict[str, dict[int, str]] = {}
    if not jobs:
        return out
    with ThreadPoolExecutor(max_workers=min(MAX_PARALLEL, len(jobs))) as pool:
        futures = [(kind, pool.submit(ask, prompt, ids)) for kind, prompt, ids in jobs]
        for kind, future in futures:
            out.setdefault(kind, {}).update(future.result())
    return out
