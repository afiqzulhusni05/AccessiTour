"""Tests for Quick help: prayer places from Kakao, and reading the AI's translation (no network).

Run from the backend folder:  pytest -v
"""

import pytest

from app.assistant_rules import build_translate_prompt, parse_translation
from app.services.prayer_places import is_muslim_place, parse_places

HERE = (37.5862, 127.0292)  # Anam station


def doc(name, x="126.9975", y="37.5335", category="", **extra):
    return {"id": name, "place_name": name, "x": x, "y": y, "category_name": category, **extra}


def test_mosques_are_kept_and_church_prayer_rooms_left_out():
    assert is_muslim_place(doc("한국이슬람교 서울중앙성원"))
    assert is_muslim_place(doc("Masjid Al-Noor"))
    assert is_muslim_place(doc("인천공항 무슬림 기도실"))
    assert is_muslim_place(doc("어떤 곳", category="종교 > 이슬람교"))
    assert not is_muslim_place(doc("새벽기도원"))
    assert not is_muslim_place(doc("OO교회 기도실", category="종교 > 기독교 > 교회"))


def test_places_are_closest_first_without_repeats():
    far = doc("부산 이슬람성원", x="129.09", y="35.20")
    near = doc("한국이슬람교 서울중앙성원")
    room = doc("서울역 무슬림 기도실", x="126.9707", y="37.5547")
    found = parse_places([far, near, near, room, doc("기도원")], *HERE, limit=5)
    assert [p["name"] for p in found] == ["서울역 무슬림 기도실", "한국이슬람교 서울중앙성원", "부산 이슬람성원"]
    assert found[0]["kind"] == "Prayer room" and found[1]["kind"] == "Mosque"
    assert found[0]["distance_m"] < found[1]["distance_m"]


def test_limit_and_bad_coordinates():
    docs = [doc(f"이슬람성원 {i}", x=str(127.0 + i / 100)) for i in range(5)] + [doc("모스크 X", x=None)]
    assert len(parse_places(docs, *HERE, limit=3)) == 3


def test_translation_is_read_from_fenced_json():
    found = parse_translation('```json\n{"korean": " 천천히 말씀해 주세요. ", "meaning": "Please speak slowly."}\n```')
    assert found.korean == "천천히 말씀해 주세요." and found.meaning == "Please speak slowly."


def test_empty_or_broken_translation_is_refused():
    with pytest.raises(ValueError):
        parse_translation('{"korean": "  ", "meaning": "x"}')
    with pytest.raises(ValueError):
        parse_translation("sorry")


def test_translate_prompt_names_the_language_and_the_sentence():
    prompt = build_translate_prompt("Saya nak ke hotel", "ms")
    assert "Malay" in prompt and "Saya nak ke hotel" in prompt
