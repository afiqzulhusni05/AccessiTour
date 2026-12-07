"""Tests for the GPT-6 Luna -> Gemini fallback and the one-time alternative
for places Kakao can't verify (no real AI or Kakao calls).

Run from the backend folder:  pytest -v
"""

import pytest

from app.services import ai_itinerary
from app.services.ai_itinerary import GeneratedStop, GeneratedStops, generate_itinerary

TRIP = dict(
    region="BUSAN", start_date="2026-11-27", end_date="2026-11-27",
    service_type="FULL_DAY", start_time=None, end_time=None,
    group_size=2, transport_preference="PUBLIC", attributes=[], budget=None,
    preferred_language="en", mobility_level="NORMAL", dietary=["HALAL"],
    dietary_notes=None, special_requests=None, guide_languages=["en"],
)


def test_an_unexpected_luna_error_falls_back_to_gemini(monkeypatch):
    def broken_luna(prompt):
        raise ValueError("unexpected Luna error")

    gemini_stops = GeneratedStops([
        GeneratedStop(
            date="2026-11-27", start_time="10:00", end_time="11:00",
            place_name="Busan Museum", activity="Visit the museum",
        )
    ])
    monkeypatch.setattr(ai_itinerary, "generate_with_baze", broken_luna)
    monkeypatch.setattr(ai_itinerary, "generate_with_gemini", lambda prompt: gemini_stops)
    monkeypatch.setattr(ai_itinerary, "find_verified_place", lambda **kwargs: None)  # no Kakao call

    stops = generate_itinerary(
        region="BUSAN", start_date="2026-11-27", end_date="2026-11-27",
        service_type="FULL_DAY", start_time=None, end_time=None,
        group_size=2, transport_preference="PUBLIC", attributes=[], budget=None,
        preferred_language="en", mobility_level="NORMAL", dietary=[],
        dietary_notes=None, special_requests=None, guide_languages=["en"],
    )

    assert [s.place_name for s in stops] == ["Busan Museum"]


# ---------- One-time alternative for places Kakao can't verify ----------


def stop(start, end, name, category="ATTRACTION", date="2026-11-27"):
    return GeneratedStop(
        date=date, start_time=start, end_time=end,
        place_name=name, place_category=category, activity=f"Visit {name}",
    )


DAY = [
    stop("09:00", "10:30", "Beomeosa Temple"),
    stop("11:00", "12:00", "Restaurant A", "FOOD"),
    stop("13:00", "14:30", "Busan Museum"),
    stop("16:00", "17:00", "Cafe B", "FOOD"),
]


def run(monkeypatch, verified, first, alternatives=None, kakao_key="test-key"):
    """Run generate_itinerary with fake AI and Kakao.

    verified: {place name: Kakao place id} that the fake Kakao finds.
    first: the stops of the main AI answer.
    alternatives: the stops of the second AI answer, or an exception both
    providers raise for it.
    Returns (stops, number of AI requests, Kakao lookups by place name, prompts).
    """
    answers = [first, alternatives]
    ai_calls, kakao_calls = [], []

    def answer():
        current = answers[len(ai_calls) - 1]
        if isinstance(current, Exception):
            raise current
        return GeneratedStops(current)

    def fake_luna(prompt):
        ai_calls.append(prompt)  # one entry per request
        return answer()

    def fake_gemini(prompt):  # the fallback for the same request
        return answer()

    def fake_kakao(names, region, place_category=None):
        name = names[1]  # [Korean name, display name]
        kakao_calls.append(name)
        if name not in verified:
            return None
        return {"kakao_place_id": verified[name], "latitude": 35.1, "longitude": 129.0}

    monkeypatch.setattr(ai_itinerary, "generate_with_baze", fake_luna)
    monkeypatch.setattr(ai_itinerary, "generate_with_gemini", fake_gemini)
    monkeypatch.setattr(ai_itinerary, "find_verified_place", fake_kakao)
    monkeypatch.setattr(ai_itinerary.settings, "kakao_rest_api_key", kakao_key)

    stops = generate_itinerary(**TRIP)
    return stops, len(ai_calls), kakao_calls, ai_calls


def names(stops):
    return [s.place_name for s in stops]


ALL_FOUND = {"Beomeosa Temple": "1", "Restaurant A": "2", "Busan Museum": "3", "Cafe B": "4"}


def test_no_alternative_request_when_every_place_is_verified(monkeypatch):
    stops, ai_calls, _, _ = run(monkeypatch, ALL_FOUND, DAY)

    assert ai_calls == 1
    assert names(stops) == ["Beomeosa Temple", "Restaurant A", "Busan Museum", "Cafe B"]
    assert all(s.latitude is not None for s in stops)


def test_a_verified_alternative_replaces_only_the_failed_place(monkeypatch):
    found = {"Beomeosa Temple": "1", "Busan Museum": "3", "Cafe B": "4", "Restaurant C": "5"}
    alternative = stop("11:00", "12:00", "Restaurant C", "FOOD")

    stops, ai_calls, _, prompts = run(monkeypatch, found, DAY, [alternative])

    assert ai_calls == 2
    assert names(stops) == ["Beomeosa Temple", "Restaurant C", "Busan Museum", "Cafe B"]
    replaced = stops[1]
    assert (replaced.date, replaced.start_time, replaced.end_time) == ("2026-11-27", "11:00", "12:00")
    assert replaced.activity == "Visit Restaurant C"
    assert replaced.latitude is not None
    # the alternative request keeps every traveler requirement of the original prompt
    assert prompts[1].startswith(prompts[0])
    assert "Restaurant A" in prompts[1] and "HALAL" in prompts[1]


def test_an_unverified_alternative_keeps_the_original_place(monkeypatch):
    found = {"Beomeosa Temple": "1", "Busan Museum": "3", "Cafe B": "4"}
    alternative = stop("11:00", "12:00", "Restaurant C", "FOOD")

    stops, ai_calls, kakao_calls, _ = run(monkeypatch, found, DAY, [alternative])

    assert ai_calls == 2  # no third request
    assert names(stops)[1] == "Restaurant A"
    assert stops[1].latitude is None
    assert kakao_calls.count("Restaurant A") == 1  # not looked up again
    assert kakao_calls.count("Restaurant C") == 1  # checked once, never retried


def test_failed_places_are_sent_together_and_can_partly_succeed(monkeypatch):
    found = {"Beomeosa Temple": "1", "Busan Museum": "3", "Restaurant C": "5"}
    alternatives = [
        stop("11:00", "12:00", "Restaurant C", "FOOD"),
        stop("16:00", "17:00", "Cafe D", "FOOD"),  # Kakao can't find this one either
    ]

    stops, ai_calls, _, prompts = run(monkeypatch, found, DAY, alternatives)

    assert ai_calls == 2  # one request for both failed places
    assert "Restaurant A" in prompts[1] and "Cafe B" in prompts[1]
    assert names(stops) == ["Beomeosa Temple", "Restaurant C", "Busan Museum", "Cafe B"]
    assert stops[3].latitude is None


@pytest.mark.parametrize("error", [RuntimeError("Gemini is down"), ValueError("bad JSON")])
def test_a_failing_alternative_request_returns_the_original_itinerary(monkeypatch, error):
    found = {"Beomeosa Temple": "1", "Busan Museum": "3", "Cafe B": "4"}

    stops, ai_calls, _, _ = run(monkeypatch, found, DAY, error)

    assert ai_calls == 2
    assert names(stops) == ["Beomeosa Temple", "Restaurant A", "Busan Museum", "Cafe B"]
    assert stops[1].latitude is None


def test_only_one_alternative_per_failed_slot_is_used(monkeypatch):
    found = {"Beomeosa Temple": "1", "Busan Museum": "3", "Cafe B": "4",
             "Restaurant C": "5", "Restaurant D": "6", "Somewhere Else": "7"}
    alternatives = [
        stop("19:00", "20:00", "Somewhere Else", "FOOD"),  # not a failed slot
        stop("11:00", "12:00", "Restaurant C", "FOOD"),
        stop("11:00", "12:00", "Restaurant D", "FOOD"),    # second answer for the same slot
    ]

    stops, _, kakao_calls, _ = run(monkeypatch, found, DAY, alternatives)

    assert names(stops) == ["Beomeosa Temple", "Restaurant C", "Busan Museum", "Cafe B"]
    assert "Somewhere Else" not in kakao_calls and "Restaurant D" not in kakao_calls


def test_an_alternative_already_in_the_itinerary_is_rejected(monkeypatch):
    found = {"Beomeosa Temple": "1", "Busan Museum": "3", "Cafe B": "4"}
    alternative = stop("11:00", "12:00", "Busan  museum", "FOOD")  # same place, other spelling

    stops, _, kakao_calls, _ = run(monkeypatch, found, DAY, [alternative])

    assert names(stops)[1] == "Restaurant A"
    assert "Busan  museum" not in kakao_calls  # rejected before asking Kakao


def test_an_alternative_at_the_same_kakao_place_as_another_stop_is_rejected(monkeypatch):
    found = {"Beomeosa Temple": "1", "Busan Museum": "3", "Cafe B": "4", "Temple Restaurant": "1"}
    alternative = stop("11:00", "12:00", "Temple Restaurant", "FOOD")

    stops, _, _, _ = run(monkeypatch, found, DAY, [alternative])

    assert names(stops)[1] == "Restaurant A"


def test_an_alternative_of_another_category_is_rejected(monkeypatch):
    found = {"Beomeosa Temple": "1", "Busan Museum": "3", "Cafe B": "4", "Haedong Yonggungsa": "5"}
    alternative = stop("11:00", "12:00", "Haedong Yonggungsa", "ATTRACTION")  # a temple instead of a meal

    stops, _, _, _ = run(monkeypatch, found, DAY, [alternative])

    assert names(stops)[1] == "Restaurant A"


def test_an_alternative_keeps_the_original_date_and_times(monkeypatch):
    found = {"Beomeosa Temple": "1", "Busan Museum": "3", "Cafe B": "4", "Restaurant C": "5"}
    # Same slot start, but the AI changed the end time: the original end is kept
    alternative = stop("11:00", "15:00", "Restaurant C", "FOOD")

    stops, _, _, _ = run(monkeypatch, found, DAY, [alternative])

    assert names(stops)[1] == "Restaurant C"
    assert (stops[1].start_time, stops[1].end_time) == ("11:00", "12:00")


def test_no_alternative_request_without_a_kakao_key(monkeypatch):
    stops, ai_calls, _, _ = run(monkeypatch, {}, DAY, kakao_key=None)

    assert ai_calls == 1
    assert names(stops) == ["Beomeosa Temple", "Restaurant A", "Busan Museum", "Cafe B"]


def test_no_alternative_request_when_no_place_at_all_is_verified(monkeypatch):
    stops, ai_calls, _, _ = run(monkeypatch, {}, DAY)  # likely Kakao itself is failing

    assert ai_calls == 1
    assert names(stops) == ["Beomeosa Temple", "Restaurant A", "Busan Museum", "Cafe B"]


def test_wheelchair_users_get_concrete_rules_and_an_access_check_per_stop():
    from app.services.ai_itinerary import mobility_instructions

    rules = mobility_instructions("WHEELCHAIR")
    assert "Bukchon Hanok Village" in rules and "at most 4 stops" in rules and "Access check:" in rules
    assert "never as a fact" in rules
    assert "Bukchon" not in mobility_instructions("SLOW_WALK") and "rest" in mobility_instructions("SLOW_WALK")
    assert "no mobility needs" in mobility_instructions("NORMAL")
    assert mobility_instructions("wheelchair") == rules  # case doesn't matter
