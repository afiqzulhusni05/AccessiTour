"""Mosques and Muslim prayer rooms near a point, from Kakao Map's keyword search.

Kakao has no "mosque" category, so several Korean search words are tried and only
places that are clearly Muslim (by name or Kakao category) are kept. This leaves out
church prayer rooms (기도원, 기도실 of a church), which would be the wrong answer.
"""

import requests

from app.places import distance_m

KAKAO_KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json"
MAX_RADIUS_M = 20000  # Kakao's largest search radius

SEARCH_WORDS = ("이슬람성원", "모스크", "무슬림 기도실")
MUSLIM_WORDS = ("이슬람", "모스크", "마스지드", "무슬림", "masjid", "mosque", "musholla", "musalla", "prayer room")
MOSQUE_WORDS = ("성원", "모스크", "마스지드", "masjid", "mosque")


class PrayerSearchError(Exception):
    """Kakao couldn't be reached or answered with an error."""


def is_muslim_place(doc: dict) -> bool:
    name = (doc.get("place_name") or "").lower()
    category = doc.get("category_name") or ""
    return any(word in name for word in MUSLIM_WORDS) or "이슬람" in category


def parse_places(docs: list[dict], lat: float, lng: float, limit: int) -> list[dict]:
    """Kakao results -> prayer places, Muslim places only, each once, closest first."""
    seen: set[str] = set()
    places = []
    for doc in docs:
        key = doc.get("id") or f'{doc.get("place_name")}-{doc.get("x")}-{doc.get("y")}'
        if key in seen or not is_muslim_place(doc):
            continue
        seen.add(key)
        try:
            p_lat, p_lng = float(doc["y"]), float(doc["x"])  # Kakao: y = latitude, x = longitude
        except (KeyError, TypeError, ValueError):
            continue
        name = doc.get("place_name") or ""
        is_mosque = any(word in name.lower() for word in MOSQUE_WORDS)
        places.append({
            "name": name,
            "kind": "Mosque" if is_mosque else "Prayer room",
            "address": doc.get("road_address_name") or doc.get("address_name") or None,
            "phone": doc.get("phone") or None,
            "latitude": p_lat,
            "longitude": p_lng,
            "distance_m": round(distance_m(lat, lng, p_lat, p_lng)),
            "kakao_url": doc.get("place_url") or None,
        })
    places.sort(key=lambda p: p["distance_m"])
    return places[:limit]


def fetch_prayer_places(api_key: str, lat: float, lng: float, radius_m: int = MAX_RADIUS_M, limit: int = 5) -> list[dict]:
    docs: list[dict] = []
    failures = 0
    for word in SEARCH_WORDS:
        try:
            response = requests.get(
                KAKAO_KEYWORD_URL,
                headers={"Authorization": f"KakaoAK {api_key}"},
                params={"query": word, "x": lng, "y": lat, "radius": min(radius_m, MAX_RADIUS_M),
                        "sort": "distance", "size": 15},
                timeout=10,
            )
            response.raise_for_status()
            docs += response.json().get("documents", [])
        except (requests.RequestException, ValueError):
            failures += 1
    if failures == len(SEARCH_WORDS):
        raise PrayerSearchError("Kakao place search failed.")
    return parse_places(docs, lat, lng, limit)
