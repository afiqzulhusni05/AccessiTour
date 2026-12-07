import datetime as dt
import json
import logging
from typing import Literal, Optional

import requests
from google import genai
from google.genai import errors
from pydantic import (
    BaseModel,
    RootModel,
    ValidationError,
)

from app.config import settings
from app.services.kakao_place import (
    find_verified_place,
    normalize_name,
)

logger = logging.getLogger(__name__)

BAZE_BASE_URL = "https://api.baze.co/v1/gateway"
BAZE_MODEL = "gpt-6-luna"

# --------------------------------------------------
# Public API response model
# --------------------------------------------------

class ItineraryStop(BaseModel):
    date: str
    start_time: str
    end_time: str
    place_name: str
    activity: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class ItineraryStops(
    RootModel[list[ItineraryStop]]
):
    pass


# --------------------------------------------------
# Internal AI output model
# --------------------------------------------------

class GeneratedStop(BaseModel):
    date: str
    start_time: str
    end_time: str

    # Name shown to the tourist.
    place_name: str

    # Korean name used only to search Kakao.
    place_name_ko: Optional[str] = None

    # Helps verify Kakao category.
    place_category: Literal[
        "FOOD",
        "ATTRACTION",
        "OTHER",
    ] = "OTHER"

    activity: str


class GeneratedStops(
    RootModel[list[GeneratedStop]]
):
    pass


# --------------------------------------------------
# Mobility rules
# --------------------------------------------------

def mobility_instructions(mobility_level: str) -> str:
    """The itinerary rules for the traveller's mobility level, as prompt text.

    Wheelchair users get concrete rules (step-free places, no steep or stair-only areas, fewer stops,
    time between them) and each stop ends with what the guide should check. Accessibility is never stated
    as a fact: the guide confirms every stop before the itinerary can be approved."""
    level = (mobility_level or "").upper()
    if level == "WHEELCHAIR":
        return """- The traveller uses a WHEELCHAIR. Plan every stop and every move between stops around that:
  - Choose places that are usually reachable without steps: large modern museums and galleries,
    department stores and malls, flat parks and riverside paths with paved walkways, and sights with
    lifts. For palaces and other heritage sites, plan only the flat main courtyards.
  - Do NOT include places that are steep, hilly, cobbled or reached mainly by stairs, for example
    Bukchon Hanok Village, Ihwa Mural Village, Gamcheon Culture Village, Haedong Yonggungsa,
    the Seongsan Ilchulbong summit, hiking trails, mountain temples, or walking up Namsan.
  - Plan at most 4 stops a day and leave at least 30 minutes between stops for travel.
  - Prefer moving by taxi (Korea has wheelchair-accessible call taxis) or by subway stations with lifts,
    not long walks.
  - End each stop's activity with one short sentence starting "Access check:" saying what the guide
    should confirm there (e.g. step-free entrance, lift to the upper floor, accessible toilet).
    Say it as something to check, never as a fact."""
    if level == "SLOW_WALK":
        return """- The traveller walks slowly. Avoid unnecessary long walks, steep routes,
  excessive stairs and overly packed schedules; leave time to rest between stops.
- Do not add wheelchair-specific considerations."""
    return "- The traveller has no mobility needs. Do not add wheelchair-specific considerations."


# --------------------------------------------------
# AI place-name rules
# --------------------------------------------------

PLACE_NAME_RULES = """
- place_name:
  Write the place name for the traveler using the language
  represented by preferred_language.

- place_name_ko:
  When reasonably confident, provide the official or commonly used Korean
  place name exactly as it would normally appear on a Korean map service.
  Prefer the real Korean map-search name over a literal translation or
  simple transliteration of the English name.

  For restaurants or cafes, include the branch name when known.

  Examples:
  "부산박물관"
  "카파도키아 부산대점"

  Do not add the city name just for searching.
  Do not add explanations or parentheses.

  If you are not reasonably confident about the official Korean
  name, return null instead of guessing.

- place_category:
  Use "FOOD" for restaurants and cafes.

  Use "ATTRACTION" for places such as museums, parks,
  markets, beaches, historical sites, religious sites,
  observatories and other tourist attractions.

  Use "OTHER" when neither category applies.

- Return only these fields for each generated stop:
  date
  start_time
  end_time
  place_name
  place_name_ko
  place_category
  activity

- Do not return latitude or longitude.
  The AI model must never guess coordinates.
  The backend will verify the place through Kakao
  and add coordinates separately.
"""


_client: genai.Client | None = None


def get_client() -> genai.Client:
    """Created on first use, so a missing key only affects AI generation."""
    global _client
    if not settings.gemini_api_key:
        raise RuntimeError("AI itinerary generation is not set up (GEMINI_API_KEY is missing).")
    if _client is None:
        _client = genai.Client(api_key=settings.gemini_api_key)
    return _client


def generate_with_baze(prompt: str) -> GeneratedStops:
    """
    Generate itinerary stops using GPT-6 Luna
    through the KU/BAZE Gateway.
    """

    if not settings.baze_api_key:
        raise RuntimeError(
            "BAZE_API_KEY is missing."
        )

    try:
        response = requests.post(
            f"{BAZE_BASE_URL}/chat/completions",
            headers={
                "Authorization": (
                    f"Bearer {settings.baze_api_key}"
                ),
                "Content-Type": "application/json",
            },
            json={
                "model": BAZE_MODEL,
                "messages": [
                {
                    "role": "user",
                    "content": (
                        prompt
                        + """

            Return the final response as valid JSON only.

            Use exactly this top-level structure:

            {
            "root": [
                {
                "date": "YYYY-MM-DD",
                "start_time": "HH:MM",
                "end_time": "HH:MM",
                "place_name": "string",
                "place_name_ko": "string or null",
                "place_category": "FOOD, ATTRACTION, or OTHER",
                "activity": "string"
                }
            ]
            }

            Do not include markdown, explanations, or text outside the JSON.
            """
                    ),
                }
            ],
                "response_format": {
                    "type": "json_object",
                },
            },
            timeout=120,
        )

        if not response.ok:
            logger.warning(
                "BAZE returned %s: %s",
                response.status_code,
                response.text[:500],
            )

        response.raise_for_status()

    except requests.RequestException as error:
        raise RuntimeError(
            "GPT-6 Luna is temporarily unavailable."
        ) from error

    try:
        data = response.json()

        content = (
            data["choices"][0]["message"]["content"]
        )

        parsed = json.loads(content)

        # GPT currently returns:
        # {"root": [...]}
        if (
            isinstance(parsed, dict)
            and "root" in parsed
        ):
            parsed = parsed["root"]

        return GeneratedStops.model_validate(parsed)

    except (
        KeyError,
        IndexError,
        TypeError,
        json.JSONDecodeError,
        ValidationError,
    ) as error:
        raise RuntimeError(
            "GPT-6 Luna returned an invalid itinerary structure."
        ) from error
def generate_with_gemini(prompt: str) -> GeneratedStops:
    """
    Generate itinerary stops using Gemini.
    """

    try:
        interaction = get_client().interactions.create(
            model="gemini-3.8-flash",
            input=prompt,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": GeneratedStops.model_json_schema(),
            },
        )

        if not interaction.output_text:
            raise RuntimeError(
                "Gemini returned no itinerary."
            )

        return GeneratedStops.model_validate_json(
            interaction.output_text
        )

    except errors.ServerError as error:
        raise RuntimeError(
            "Gemini is temporarily unavailable."
        ) from error

    except errors.ClientError as error:
        raise RuntimeError(
            "Gemini rejected the request."
        ) from error

    except ValidationError as error:
        raise RuntimeError(
            "Gemini returned an invalid itinerary structure."
        ) from error
        
        
# --------------------------------------------------
# Generate stops with GPT-6 Luna, falling back to Gemini
# --------------------------------------------------

def generate_stops(prompt: str) -> GeneratedStops:
    """
    Ask GPT-6 Luna, or Gemini if Luna fails for any reason.
    Raises when Gemini fails too.
    """

    logger.debug("Trying GPT-6 Luna")

    try:
        generated_stops = generate_with_baze(prompt)
        logger.info("Stops generated with GPT-6 Luna")

    except Exception as error:
        logger.warning(
            "GPT-6 Luna failed (%s); falling back to Gemini",
            error,
        )

        generated_stops = generate_with_gemini(prompt)
        logger.info("Stops generated with Gemini")

    return generated_stops


# --------------------------------------------------
# Verify places with Kakao
# --------------------------------------------------

def verify_stop(
    stop: GeneratedStop,
    region: str,
) -> Optional[dict]:
    """
    The Kakao place for one generated stop,
    or None when Kakao cannot confidently verify it.
    """

    logger.debug(
        "Checking place %r (Korean %r, category %s)",
        stop.place_name,
        stop.place_name_ko,
        stop.place_category,
    )

    # kakao_place.py logs whether the place was verified
    return find_verified_place(
        names=[
            stop.place_name_ko,
            stop.place_name,
        ],
        region=region,
        place_category=stop.place_category,
    )


# --------------------------------------------------
# One alternative for places Kakao cannot verify
# --------------------------------------------------

def slot_of(stop: GeneratedStop) -> Optional[tuple]:
    """(date, start time) of a stop, or None when either can't be read."""
    try:
        return (
            dt.date.fromisoformat(stop.date),
            dt.time.fromisoformat(stop.start_time),
        )
    except (TypeError, ValueError):
        return None


def name_key(name: str) -> str:
    """A place name for comparing duplicates. normalize_name keeps only
    Latin letters, digits and Hangul, so other scripts fall back to the plain name."""
    return normalize_name(name or "") or (name or "").strip().lower()


def stop_line(stop: GeneratedStop) -> str:
    return (
        f"- {stop.date} {stop.start_time}-{stop.end_time}: "
        f"{stop.place_name} ({stop.place_category})"
    )


def alternatives_prompt(
    prompt: str,
    stops: list[GeneratedStop],
    failed: list[int],
) -> str:
    """The original prompt, so every traveler requirement and rule still applies,
    followed by the task of replacing only the places Kakao could not find."""

    all_stops = "\n".join(stop_line(stop) for stop in stops)
    failed_stops = "\n".join(
        stop_line(stops[i])
        + f"\n  Korean name: {stops[i].place_name_ko or 'unknown'}"
        + f"\n  Activity: {stops[i].activity}"
        for i in failed
    )

    return (
        prompt
        + f"""

ALTERNATIVE PLACES TASK

The itinerary has already been created. These are all of its stops:
{all_stops}

The map service could not find these places:
{failed_stops}

Do NOT create a new itinerary.
For EACH place the map service could not find, suggest ONE different real place that:
- has the same place_category,
- serves the same purpose in the plan (for example the same meal, a cafe break or a sight),
- follows every traveler requirement and rule above,
- is close to the stops before and after it,
- is not any place already listed above.

Copy date, start_time and end_time exactly from the place it replaces.
Return only the replacement stops.
"""
    )


def find_alternatives(
    prompt: str,
    stops: list[GeneratedStop],
    matches: list[Optional[dict]],
    failed: list[int],
    region: str,
) -> dict[int, tuple[GeneratedStop, dict]]:
    """
    Ask the AI once for a different place for every stop Kakao could not
    verify, and check each suggestion with Kakao once.

    Returns {stop index: (replacement stop, Kakao place)} for the suggestions
    Kakao verified. A stop without one keeps its original place.

    Never raises: this is optional, so any failure only means no replacements.
    An exception escaping generate_itinerary would make the draft worker
    generate the whole itinerary again, or (for a ValueError) give up on it.
    """

    try:
        return _find_alternatives(prompt, stops, matches, failed, region)

    except Exception as error:
        logger.warning("Alternative places skipped: %s", error)
        return {}


def _find_alternatives(
    prompt: str,
    stops: list[GeneratedStop],
    matches: list[Optional[dict]],
    failed: list[int],
    region: str,
) -> dict[int, tuple[GeneratedStop, dict]]:

    # Replacements are matched to failed stops by their slot. Two failed
    # stops in the same slot can't be told apart, so neither is replaced.
    failed_by_slot: dict[tuple, int] = {}
    shared_slots = set()
    for i in failed:
        slot = slot_of(stops[i])
        if slot is None:
            continue
        if slot in failed_by_slot:
            shared_slots.add(slot)
        failed_by_slot[slot] = i
    for slot in shared_slots:
        del failed_by_slot[slot]

    if not failed_by_slot:
        return {}

    suggestions = generate_stops(
        alternatives_prompt(prompt, stops, sorted(failed_by_slot.values()))
    )

    used_names = {name_key(stop.place_name) for stop in stops}
    used_place_ids = {match["kakao_place_id"] for match in matches if match}
    tried = set()
    replacements = {}

    for suggestion in suggestions.root:
        i = failed_by_slot.get(slot_of(suggestion))

        # Not one of the failed stops, or that stop already had its one try
        if i is None or i in tried:
            continue
        tried.add(i)

        original = stops[i]

        if (
            original.place_category != "OTHER"
            and suggestion.place_category != original.place_category
        ):
            logger.info(
                "Alternative %r for %r rejected: category %s, not %s",
                suggestion.place_name,
                original.place_name,
                suggestion.place_category,
                original.place_category,
            )
            continue

        key = name_key(suggestion.place_name)
        if key in used_names:
            logger.info(
                "Alternative %r for %r rejected: already in the itinerary",
                suggestion.place_name,
                original.place_name,
            )
            continue

        match = verify_stop(suggestion, region)
        if match is None:
            logger.info(
                "Alternative %r for %r not verified; keeping the original",
                suggestion.place_name,
                original.place_name,
            )
            continue

        if match["kakao_place_id"] in used_place_ids:
            logger.info(
                "Alternative %r for %r rejected: same Kakao place as another stop",
                suggestion.place_name,
                original.place_name,
            )
            continue

        # Only the place changes: the date, times and position stay the original's
        replacements[i] = (
            original.model_copy(
                update=dict(
                    place_name=suggestion.place_name,
                    place_name_ko=suggestion.place_name_ko,
                    place_category=suggestion.place_category,
                    activity=suggestion.activity,
                )
            ),
            match,
        )
        used_names.add(key)
        used_place_ids.add(match["kakao_place_id"])
        logger.info(
            "Replaced %r with verified alternative %r",
            original.place_name,
            suggestion.place_name,
        )

    unmatched = len(failed_by_slot) - len(tried)
    if unmatched:
        logger.info("No usable alternative returned for %s stop(s)", unmatched)

    return replacements


# --------------------------------------------------
# Attach verified Kakao coordinates
# --------------------------------------------------

def attach_verified_coordinates(
    generated_stops: GeneratedStops,
    region: str,
    matches: Optional[list[Optional[dict]]] = None,
) -> list[ItineraryStop]:
    """
    Convert Gemini's internal GeneratedStop objects into
    the public ItineraryStop response.

    Coordinates are added only when Kakao confidently
    verifies the place. Pass matches (one Kakao result per
    stop, from verify_stop) when the places were already checked.
    """

    final_stops = []

    for index, stop in enumerate(generated_stops.root):
        latitude = None
        longitude = None

        if matches is None:
            place = verify_stop(stop, region)
        else:
            place = matches[index]

        if place:
            latitude = place["latitude"]
            longitude = place["longitude"]

        final_stops.append(
            ItineraryStop(
                date=stop.date,
                start_time=stop.start_time,
                end_time=stop.end_time,
                place_name=stop.place_name,
                activity=stop.activity,
                latitude=latitude,
                longitude=longitude,
            )
        )

    return final_stops


# --------------------------------------------------
# Generate itinerary
# --------------------------------------------------

def generate_itinerary(
    region: str,
    start_date: str,
    end_date: str,
    service_type: str,
    start_time: Optional[str],
    end_time: Optional[str],
    group_size: int,
    transport_preference: str,
    attributes: list[str],
    budget: Optional[int],
    preferred_language: str,
    mobility_level: str,
    dietary: list[str],
    dietary_notes: Optional[str],
    special_requests: Optional[str],
    guide_languages: list[str],
) -> list[ItineraryStop]:

    # Prepare list values for AI prompt.
    attributes_text = (
        ", ".join(attributes)
        if attributes
        else "None"
    )

    dietary_text = (
        ", ".join(dietary)
        if dietary
        else "None"
    )

    guide_languages_text = (
        ", ".join(guide_languages)
        if guide_languages
        else "None"
    )

    dietary_notes_text = (
        dietary_notes
        if dietary_notes
        else "None"
    )

    special_requests_text = (
        special_requests
        if special_requests
        else "None"
    )

    budget_text = (
        str(budget)
        if budget is not None
        else "Not provided"
    )

    # --------------------------------------------------
    # Validate service type
    # --------------------------------------------------

    if service_type == "MICRO":
        if (
            start_time is None
            or end_time is None
        ):
            raise ValueError(
                (
                    "MICRO service requires "
                    "start_time and end_time."
                )
            )

    elif service_type == "FULL_DAY":
        if (
            start_time is not None
            or end_time is not None
        ):
            raise ValueError(
                (
                    "FULL_DAY service should not have "
                    "start_time or end_time."
                )
            )

    else:
        raise ValueError(
            (
                "service_type must be "
                "MICRO or FULL_DAY."
            )
        )

    # --------------------------------------------------
    # Service-specific instructions
    # --------------------------------------------------

    if service_type == "MICRO":
        service_instructions = f"""
This is a MICRO trip segment.

- Generate itinerary stops only for {start_date}.
- Every stop must be between {start_time} and {end_time}.
- Do not generate activities outside this time range.
"""

    else:
        service_instructions = f"""
This is a FULL_DAY trip segment.

- Generate itinerary stops covering every date from
  {start_date} to {end_date}.
- Create a reasonable full-day schedule for each date.
- Do not invent hotel check-in, arrival, or departure times.
"""

    # --------------------------------------------------
    # Shared AI prompt
    # --------------------------------------------------

    prompt = f"""
You are the AI itinerary generator for AccessiTour.

The backend sends you information for ONE booked trip segment.
Create a personalized itinerary for this segment only.

TRIP SEGMENT INFORMATION

Region:
{region}

Start date:
{start_date}

End date:
{end_date}

Service type:
{service_type}

Start time:
{start_time}

End time:
{end_time}

Group size:
{group_size}

Transport preference:
{transport_preference}

Traveler attributes:
{attributes_text}

Guide fee budget in KRW:
{budget_text}

Preferred language:
{preferred_language}

Mobility level:
{mobility_level}

Dietary requirements:
{dietary_text}

Dietary notes:
{dietary_notes_text}

Special requests:
{special_requests_text}

Selected guide languages:
{guide_languages_text}


SERVICE RULES

{service_instructions}


ITINERARY RULES

- Generate an itinerary only for this trip segment.

- Recommend real places in {region} where reasonably confident.

- Do not invent fictional attractions, restaurants, cafes,
  museums, stations or businesses.

- Use the traveler attributes when choosing places
  and activities.

- Respect the transport preference:
  {transport_preference}.

- Respect the mobility level:
  {mobility_level}.

{mobility_instructions(mobility_level)}

- Respect all dietary requirements:
  {dietary_text}.

- Also consider these dietary notes:
  {dietary_notes_text}.

- Treat dietary requirements such as HALAL as traveler
  preferences or requirements, not as verified facts
  about a restaurant.

- Seafood, vegetarian, pork-free or alcohol-free food
  must not automatically be considered HALAL.

- Do not describe a restaurant, cafe, dish, or meal as
  "Halal", "Halal-certified", or guaranteed to satisfy
  the traveler's dietary requirement unless that status
  has been explicitly verified by reliable external data.

- If dietary compliance has not been verified, use neutral
  wording and recommend confirming the requirement with
  the restaurant.

- Never invent Halal certification or dietary compliance.

- Consider these special requests:
  {special_requests_text}.

- Keep consecutive stops geographically reasonable.

- Leave enough time between stops for travel.

- Do not invent a hotel, hotel location, arrival time
  or departure time.

- Do not confidently invent changing real-world facts
  such as opening hours, accessibility facilities
  or Halal certification.

- The budget value is the guide fee budget.
  Do not treat it as the tourist's total food,
  attraction or transportation budget.

- Write the activity description using the language
  represented by:
  {preferred_language}.

- All dates must use YYYY-MM-DD.

- All times must use 24-hour HH:MM.

- Return the stops in chronological order.


PLACE OUTPUT RULES

{PLACE_NAME_RULES}


The backend will separately handle:
- place verification
- latitude and longitude
- accessibility-check labels
- who edited an itinerary item
- database IDs
"""

    # --------------------------------------------------
    # Generate with primary AI provider
    # --------------------------------------------------

    # This call may raise: the draft worker then retries the whole itinerary.
    generated_stops = generate_stops(prompt)

    # Kakao verifies every generated place
    # and fills coordinates only when confident.
    stops = list(generated_stops.root)
    matches = [verify_stop(stop, region) for stop in stops]

    # One extra AI request for the places Kakao could not find, and only one:
    # its suggestions are checked once and never retried. Skipped without a
    # Kakao key, or when no place at all was found (most likely Kakao itself
    # is failing, so new suggestions would fail too).
    failed = [i for i, match in enumerate(matches) if match is None]

    if (
        failed
        and len(failed) < len(stops)
        and settings.kakao_rest_api_key
    ):
        replacements = find_alternatives(prompt, stops, matches, failed, region)

        for i, (replacement, match) in replacements.items():
            stops[i] = replacement
            matches[i] = match

    return attach_verified_coordinates(
        GeneratedStops(stops),
        region,
        matches,
    )