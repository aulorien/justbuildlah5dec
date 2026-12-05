"""The ONLY module that talks to Gemini.

Every public function returns a valid schema object. Without GEMINI_API_KEY,
or when a live call fails, it returns committed static assets or deterministic
mock content so the app works end-to-end. Results are cached in memory per
(function, args).
"""
import json
import logging
import os
from pathlib import Path
from typing import Dict, Optional, Tuple

from schemas import AskResponse, DialogueLine, DialogueSet

log = logging.getLogger("timewalk.gemini")

GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-latest")
STATIC_ASSETS = Path(__file__).resolve().parent.parent / "static" / "assets"
_cache: Dict[Tuple, object] = {}
_client_obj = None


def is_live() -> bool:
    return bool(os.getenv("GEMINI_API_KEY"))


def _client():
    """Lazily build the google-genai client; None when no key or SDK."""
    global _client_obj
    if _client_obj is not None or not is_live():
        return _client_obj
    try:
        from google import genai

        _client_obj = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    except Exception as exc:  # SDK missing or bad key
        log.warning("Gemini client unavailable: %s", exc)
        _client_obj = None
    return _client_obj


def clear_cache() -> None:
    _cache.clear()


# --------------------------------------------------------------------------
# Mock content. Clearly imagined: nobody recorded what these people said.
# --------------------------------------------------------------------------
MOCK_DIALOGUE: Dict[Tuple[str, str], list] = {
    ("padang-1963", "listeners-1"): [
        ("Clerk", "My boss let us go early. Said today we must see this ourselves."),
        ("Wife", "So many people. I cannot even see the steps from here."),
        ("Clerk", "Doesn't matter. We hear him, enough already."),
    ],
    ("padang-1963", "listeners-2"): [
        ("Student", "Merdeka means we decide for ourselves now, right?"),
        ("Uncle", "Means the British don't decide. Who decides, we see lah."),
        ("Student", "My father says he never thought he'd live to see this."),
    ],
    ("padang-1963", "listeners-3"): [
        ("Hawker", "Sold out all my kacang puteh before noon."),
        ("Friend", "Everyone hungry for history today."),
        ("Hawker", "History also must eat, what."),
    ],
    ("pasir-panjang-1942", "section-1"): [
        ("Private", "Hear that? Closer than this morning."),
        ("Corporal", "Keep your head down and your eyes on the road."),
        ("Private", "They said Singapore would never fall."),
    ],
    ("pasir-panjang-1942", "section-2"): [
        ("Gunner", "How many rounds left?"),
        ("Loader", "Enough for one good go. Maybe two."),
        ("Gunner", "Then we make the first one count."),
    ],
    ("pasir-panjang-1942", "section-3"): [
        ("Sergeant", "Write your letter now, son. Give it to me."),
        ("Private", "I don't know what to say to her."),
        ("Sergeant", "Tell her you were brave. You are."),
    ],
}

MOCK_ANSWERS = {
    "padang-1963": (
        "On 31 August 1963 Lee Kuan Yew addressed a crowd at the Padang and "
        "declared Singapore's de facto independence from Britain, ahead of "
        "merger with Malaysia on 16 September 1963. The Padang, facing City "
        "Hall, was the city's main stage for public rallies."
    ),
    "pasir-panjang-1942": (
        "On 13 and 14 February 1942 the 1st and 2nd Battalions of the Malay "
        "Regiment, with British and Australian units, defended the Pasir Panjang "
        "ridge against the Japanese 18th Division. C Company, led by Second "
        "Lieutenant Adnan Saidi, made a last stand at Bukit Chandu. Singapore "
        "surrendered on 15 February 1942."
    ),
}
MOCK_SOURCES = ["National Archives of Singapore", "National Library Board Infopedia"]


def _load_static_dialogue(scene_id: str, group_id: str, source: str) -> Optional[DialogueSet]:
    path = STATIC_ASSETS / scene_id / "dialogue.json"
    if not path.exists():
        return None
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        lines = payload.get("groups", {}).get(group_id)
        if not lines:
            return None
        return DialogueSet(
            scene_id=scene_id,
            group_id=group_id,
            label=payload.get("label", "imagined"),
            lines=[DialogueLine(**line) for line in lines],
            source=source,
        )
    except Exception as exc:
        log.warning("Failed reading %s: %s", path, exc)
        return None


def _mock_dialogue(scene_id: str, group_id: str, source: str) -> DialogueSet:
    if source == "mock":
        static_set = _load_static_dialogue(scene_id, group_id, source="mock")
        if static_set is not None:
            return static_set
    raw = MOCK_DIALOGUE.get((scene_id, group_id)) or [
        ("Passer-by", "Did you hear? Something is happening today."),
        ("Friend", "Come, let's go and see."),
    ]
    return DialogueSet(
        scene_id=scene_id,
        group_id=group_id,
        lines=[DialogueLine(speaker=s, text=t) for s, t in raw],
        source=source,
    )


# --------------------------------------------------------------------------
# Public functions
# --------------------------------------------------------------------------
def get_dialogue(scene_id: str, group_id: str, context: str = "") -> DialogueSet:
    key = ("dialogue", scene_id, group_id)
    if key in _cache:
        return _cache[key]
    client = _client()
    if client is None:
        result = _mock_dialogue(scene_id, group_id, "mock")
    else:
        try:
            prompt = (
                "Write 3 short lines of overheard dialogue between ordinary people "
                f"in this historical scene: {context}. Group id: {group_id}. "
                "Plain, period-appropriate Singapore English, no slurs, no gore. "
                'Return JSON: {"lines":[{"speaker":"","text":""}]}'
            )
            resp = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
                config={"response_mime_type": "application/json"},
            )
            data = json.loads(resp.text)
            result = DialogueSet(
                scene_id=scene_id,
                group_id=group_id,
                lines=[DialogueLine(**l) for l in data["lines"]][:4],
                source="gemini",
            )
        except Exception as exc:
            log.warning("get_dialogue fallback: %s", exc)
            result = _mock_dialogue(scene_id, group_id, "fallback")
    _cache[key] = result
    return result


def ask_the_past(scene_id: str, question: str, context: str = "") -> AskResponse:
    key = ("ask", scene_id, question.strip().lower())
    if key in _cache:
        return _cache[key]
    mock = MOCK_ANSWERS.get(scene_id, "This place has many stories. Try asking about the people here.")
    client = _client()
    if client is None:
        result = AskResponse(scene_id=scene_id, answer=mock, sources=MOCK_SOURCES, source="mock")
    else:
        try:
            from google.genai import types

            resp = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=(
                    f"Scene: {context}\nVisitor question: {question}\n"
                    "Answer in under 90 words, factual, say if uncertain."
                ),
                config=types.GenerateContentConfig(
                    tools=[types.Tool(google_search=types.GoogleSearch())]
                ),
            )
            sources = []
            try:
                meta = resp.candidates[0].grounding_metadata
                sources = [c.web.title for c in (meta.grounding_chunks or []) if c.web][:4]
            except Exception:
                pass
            result = AskResponse(scene_id=scene_id, answer=resp.text.strip(), sources=sources, source="gemini")
        except Exception as exc:
            log.warning("ask_the_past fallback: %s", exc)
            result = AskResponse(scene_id=scene_id, answer=mock, sources=MOCK_SOURCES, source="fallback")
    _cache[key] = result
    return result


def synthesize_voice(text: str, voice: str = "Kore") -> Optional[bytes]:
    """Generate spoken audio (WAV/PCM bytes) via Gemini TTS; None in mock mode."""
    key = ("tts", voice, text)
    if key in _cache:
        return _cache[key]  # type: ignore[return-value]
    client = _client()
    if client is None:
        return None
    try:
        try:
            from google.genai import types

            cfg = types.GenerateContentConfig(
                response_modalities=["AUDIO"],
                speech_config=types.SpeechConfig(
                    voice_config=types.VoiceConfig(
                        prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice)
                    )
                ),
            )
        except ImportError:
            cfg = {
                "response_modalities": ["AUDIO"],
                "speech_config": {
                    "voice_config": {"prebuilt_voice_config": {"voice_name": voice}}
                },
            }

        resp = client.models.generate_content(
            model=os.getenv("GEMINI_TTS_MODEL", "gemini-2.5-flash-tts"),
            contents=text,
            config=cfg,
        )
        for part in resp.candidates[0].content.parts:
            if getattr(part, "inline_data", None):
                data = part.inline_data.data
                _cache[key] = data
                return data
    except Exception as exc:
        log.warning("synthesize_voice failed: %s", exc)
    return None


def generate_dome_image(prompt: str) -> Optional[bytes]:
    """Offline asset generation (scripts/generate_assets.py). None in mock mode."""
    client = _client()
    if client is None:
        return None
    try:
        resp = client.models.generate_content(
            model=os.getenv("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image"),
            contents=prompt,
        )
        for part in resp.candidates[0].content.parts:
            if getattr(part, "inline_data", None):
                return part.inline_data.data
    except Exception as exc:
        log.warning("generate_dome_image failed: %s", exc)
    return None
