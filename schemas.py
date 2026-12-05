"""Pydantic models shared by the API and the Gemini service."""
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field

Label = Literal["recorded", "reconstructed", "imagined"]


class Location(BaseModel):
    lat: float
    lng: float
    radius_m: float = 150
    heading_deg: float = 0
    pano_lat: Optional[float] = None  # Street View search point for simulation
    pano_lng: Optional[float] = None


class Figure(BaseModel):
    id: str
    kind: Literal["standing", "crouching", "prone", "speaker"] = "standing"
    bearing_deg: float  # direction from viewer, 0 = north
    distance_m: float
    rot_y: float = 0
    group: Optional[str] = None
    color: str = "#6b5b45"


class AudioSource(BaseModel):
    id: str
    label: Label
    bearing_deg: float
    distance_m: float
    group: Optional[str] = None


class Caption(BaseModel):
    t: float
    text: str


class TimelineMark(BaseModel):
    year: str
    label: str


class Scene(BaseModel):
    id: str
    title: str
    era: str
    summary: str
    location: Location
    content_note: Optional[str] = None
    ambience: Literal["crowd", "battlefield"]
    tint: str = "#8a6a3a"
    figures: List[Figure]
    audio_sources: List[AudioSource]
    captions: Dict[str, List[Caption]] = {}
    caption_label: Label = "recorded"
    caption_source: Optional[str] = None
    timeline: List[TimelineMark] = []
    audio_note: Optional[str] = None  # e.g. synthetic voice disclosure


class Trail(BaseModel):
    id: str
    title: str
    description: str
    scene_ids: List[str]


class LocateResponse(BaseModel):
    scene_id: str
    title: str
    distance_m: float
    bearing_deg: float
    in_range: bool


class DialogueLine(BaseModel):
    speaker: str
    text: str


class DialogueSet(BaseModel):
    scene_id: str
    group_id: str
    label: Label = "imagined"
    lines: List[DialogueLine]
    source: Literal["gemini", "mock", "fallback"] = "mock"


class AskRequest(BaseModel):
    scene_id: str
    question: str = Field(min_length=1, max_length=500)


class AskResponse(BaseModel):
    scene_id: str
    answer: str
    sources: List[str] = []
    source: Literal["gemini", "mock", "fallback"] = "mock"


class FeedbackRequest(BaseModel):
    scene_id: Optional[str] = None
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=2000)


class ConfigResponse(BaseModel):
    maps_api_key: str
    ai_live: bool
