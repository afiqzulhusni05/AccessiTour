"""Tests for the assistant's rules (no AI, no database).

Run from the backend folder:  pytest -v
"""

import base64

import pytest

from app.assistant_rules import (
    ACCESS_WORDS, FOOD_WORDS, MEDICAL_WORDS, ImageError, asks_about, build_prompt, decode_image, is_emergency,
    parse_answer,
)


@pytest.mark.parametrize("message", [
    "My mother fell down and can't stand", "Call an AMBULANCE please", "Ayah saya pengsan",
    "Kecemasan! Tolong saya", "도와주세요 사람이 쓰러졌어요",
])
def test_emergencies_are_spotted(message):
    assert is_emergency(message)


@pytest.mark.parametrize("message", [
    "Where can I eat halal food?", "Is Gyeongbokgung wheelchair accessible?", "Di mana tandas OKU?",
    "Can you help me find a cafe?", "Tolong saya cari restoran halal",
])
def test_ordinary_questions_are_not_emergencies(message):
    assert not is_emergency(message)


def test_question_topics():
    assert asks_about("Any halal restaurant near here?", FOOD_WORDS)
    assert asks_about("Saya lapar, nak makan", FOOD_WORDS)
    assert asks_about("Where is the nearest hospital?", MEDICAL_WORDS)
    assert not asks_about("Where is the nearest toilet?", FOOD_WORDS)
    assert asks_about("Where is the nearest accessible toilet?", ACCESS_WORDS)
    assert asks_about("Di mana tandas OKU?", ACCESS_WORDS)
    assert asks_about("장애인 화장실 어디예요?", ACCESS_WORDS)


def test_a_photo_is_decoded():
    jpeg = b"\xff\xd8\xff\xe0" + b"0" * 20
    raw, mime = decode_image("data:image/jpeg;base64," + base64.b64encode(jpeg).decode())
    assert raw == jpeg and mime == "image/jpeg"


def test_bad_photos_are_refused():
    with pytest.raises(ImageError):
        decode_image("not base64!!")
    with pytest.raises(ImageError):
        decode_image(base64.b64encode(b"GIF89a....").decode())


def test_prompt_holds_the_rules_facts_and_question():
    prompt = build_prompt("Where is the toilet?", "ms", {"next_stop": "Gyeongbokgung"},
                          [{"role": "traveller", "content": "Hi"}])
    assert "Malay" in prompt and "Gyeongbokgung" in prompt
    assert "TRAVELLER: Where is the toilet?" in prompt and "traveller: Hi" in prompt


def test_answers_are_read_even_with_fences():
    answer = parse_answer('```json\n{"reply": "Go left.", "korean_phrase": null}\n```')
    assert answer.reply == "Go left." and answer.korean_phrase is None
    answer = parse_answer('Sure! {"reply": "Show this to the driver.", "korean_phrase": "휠체어를 실어 주세요."}')
    assert answer.korean_phrase == "휠체어를 실어 주세요."


def test_unreadable_answers_raise():
    with pytest.raises(ValueError):
        parse_answer("I am not JSON")
