"""Asks the AI model for the assistant's answer.

Same providers as the AI itinerary (app/services/ai_itinerary.py): GPT-6 Luna through
the KU/BAZE gateway first, Gemini if that fails. Both can read an attached photo.
"""

import base64
import logging

import requests

from collections.abc import Callable
from typing import TypeVar

from app.assistant_rules import AssistantAnswer, parse_answer
from app.config import settings
from app.services.ai_itinerary import BAZE_BASE_URL, BAZE_MODEL, get_client

logger = logging.getLogger(__name__)

GEMINI_MODEL = "gemini-3.8-flash"
TIMEOUT_SECONDS = 60


class AssistantUnavailable(Exception):
    """No AI provider could answer right now."""


def ask_baze(prompt: str, image: tuple[bytes, str] | None) -> str:
    if not settings.baze_api_key:
        raise RuntimeError("BAZE_API_KEY is missing.")
    if image is None:
        content: str | list = prompt
    else:
        raw, mime = image
        content = [
            {"type": "text", "text": prompt},
            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{base64.b64encode(raw).decode()}"}},
        ]
    response = requests.post(
        f"{BAZE_BASE_URL}/chat/completions",
        headers={"Authorization": f"Bearer {settings.baze_api_key}", "Content-Type": "application/json"},
        json={
            "model": BAZE_MODEL,
            "messages": [{"role": "user", "content": content}],
            "response_format": {"type": "json_object"},
        },
        timeout=TIMEOUT_SECONDS,
    )
    if not response.ok:
        logger.warning("BAZE returned %s: %s", response.status_code, response.text[:300])
    response.raise_for_status()
    return response.json()["choices"][0]["message"]["content"]


def ask_gemini(prompt: str, image: tuple[bytes, str] | None) -> str:
    from google.genai import types

    contents: list = [prompt]
    if image is not None:
        raw, mime = image
        contents = [types.Part.from_bytes(data=raw, mime_type=mime), prompt]
    result = get_client().models.generate_content(
        model=GEMINI_MODEL,
        contents=contents,
        config=types.GenerateContentConfig(response_mime_type="application/json"),
    )
    if not result.text:
        raise RuntimeError("Gemini returned no answer.")
    return result.text


T = TypeVar("T")


def ask_json(prompt: str, parse: Callable[[str], T], image: tuple[bytes, str] | None = None) -> T:
    """The answer from the first provider whose reply `parse` can read."""
    for name, provider in (("GPT-6 Luna", ask_baze), ("Gemini", ask_gemini)):
        try:
            return parse(provider(prompt, image))
        except Exception as error:  # any failure: try the next provider
            logger.warning("Assistant: %s failed (%s)", name, error)
    raise AssistantUnavailable("No AI provider answered.")


def ask(prompt: str, image: tuple[bytes, str] | None = None) -> AssistantAnswer:
    """The assistant's answer from the first provider that gives a readable one."""
    return ask_json(prompt, parse_answer, image)
