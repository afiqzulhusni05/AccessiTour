"""Tests for translating stop descriptions (no AI or database needed).

Run from the backend folder:  pytest -v
"""

import json

import pytest

from app.translate_rules import TranslationCache, run_parallel, build_name_prompt, build_prompt, parse_translations


def test_the_prompt_names_the_language_and_carries_every_description():
    prompt = build_prompt({7: "Explore the palace.", 9: "Lunch: halal"}, "ko")
    assert "Korean" in prompt
    payload = json.loads(prompt[prompt.index("{"):])
    assert payload == {"7": "Explore the palace.", "9": "Lunch: halal"}


def test_translations_are_read_for_the_stops_asked_about():
    assert parse_translations('{"7": "궁궐을 둘러보세요.", "8": "not asked", "x": "bad key"}', {7, 9}) == {7: "궁궐을 둘러보세요."}
    assert parse_translations('{"items": {"9": " 점심: 할랄 "}}', {9}) == {9: "점심: 할랄"}


@pytest.mark.parametrize("raw", ['{}', '[]', '{"7": ""}', "not json"])
def test_an_answer_without_translations_is_refused_so_the_next_provider_is_tried(raw):
    with pytest.raises(ValueError):
        parse_translations(raw, {7})


def test_the_cache_remembers_by_language_and_text_and_forgets_the_oldest():
    cache = TranslationCache(limit=2)
    cache.put("ko", "Hello", "안녕하세요")
    assert cache.get("ko", "Hello") == "안녕하세요"
    assert cache.get("ms", "Hello") is None
    cache.put("ko", "A", "가")
    cache.put("ko", "B", "나")  # over the limit: "Hello" goes
    assert cache.get("ko", "Hello") is None and cache.get("ko", "B") == "나"


def test_names_ask_for_the_official_local_name_not_a_literal_translation():
    prompt = build_name_prompt({3: "Gyeongbokgung Palace"}, "ko")
    assert "Korean" in prompt and "official" in prompt and "경복궁" in prompt
    assert json.loads(prompt[prompt.rindex("\n\n") + 2:]) == {"3": "Gyeongbokgung Palace"}


def test_requests_run_at_the_same_time_and_are_gathered_by_kind():
    import time

    def slow_ask(prompt, ids):
        time.sleep(0.3)  # like waiting for the AI
        return {i: f"{prompt}-{i}" for i in ids}

    started = time.monotonic()
    out = run_parallel([("items", "a", {1, 2}), ("names", "n", {1}), ("items", "b", {3})], slow_ask)
    assert time.monotonic() - started < 0.6  # three 0.3 s requests together, not 0.9 s one after another
    assert out == {"items": {1: "a-1", 2: "a-2", 3: "b-3"}, "names": {1: "n-1"}}
    assert run_parallel([], slow_ask) == {}


def test_readers_of_other_languages_get_latin_letters_never_hangul():
    prompt = build_name_prompt({5: "할랄 부산집"}, "en")
    assert "Romanization" in prompt and "Never answer in Hangul" in prompt and "Halal Busan Jip" in prompt
    assert "official or commonly used Korean name" not in prompt
    assert "Never answer in Hangul" not in build_name_prompt({5: "Halal Busan Jib"}, "ko")
