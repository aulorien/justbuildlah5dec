"""Loads scene content from data/scenes.json and does geofencing."""
import json
import math
from functools import lru_cache
from pathlib import Path
from typing import List, Optional

from schemas import LocateResponse, Scene, Trail

DATA = Path(__file__).resolve().parent.parent / "data" / "scenes.json"


@lru_cache(maxsize=1)
def _load():
    raw = json.loads(DATA.read_text(encoding="utf-8"))
    return [Scene(**s) for s in raw["scenes"]], [Trail(**t) for t in raw["trails"]]


def scenes() -> List[Scene]:
    return _load()[0]


def trails() -> List[Trail]:
    return _load()[1]


def get_scene(scene_id: str) -> Optional[Scene]:
    return next((s for s in scenes() if s.id == scene_id), None)


def haversine_m(lat1, lng1, lat2, lng2) -> float:
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def bearing_deg(lat1, lng1, lat2, lng2) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lng2 - lng1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def locate(lat: float, lng: float) -> LocateResponse:
    best = min(scenes(), key=lambda s: haversine_m(lat, lng, s.location.lat, s.location.lng))
    d = haversine_m(lat, lng, best.location.lat, best.location.lng)
    return LocateResponse(
        scene_id=best.id,
        title=best.title,
        distance_m=round(d, 1),
        bearing_deg=round(bearing_deg(lat, lng, best.location.lat, best.location.lng), 1),
        in_range=d <= best.location.radius_m,
    )
