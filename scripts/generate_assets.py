"""Offline asset generation. Calls gemini_service only (guardrail).

Usage: python3 scripts/generate_assets.py
Writes static/assets/<scene>/dome.png when a Gemini key is set; otherwise
prints what it would generate.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from services import gemini_service, scene_service  # noqa: E402

PROMPTS = {
    "padang-1963": "Equirectangular 360 photo, Padang Singapore 31 August 1963, City Hall steps, dense crowd, flags, black and white archival look",
    "bukit-panjang-1942": "Equirectangular 360 photo, Bukit Panjang Singapore February 1942, hillside scrub and rubber trees, dirt road, distant smoke, archival look",
}

for scene in scene_service.scenes():
    out = ROOT / "static" / "assets" / scene.id / "dome.png"
    data = gemini_service.generate_dome_image(PROMPTS[scene.id])
    if data is None:
        print(f"[mock] {scene.id}: no key or call failed, would write {out.relative_to(ROOT)}")
        continue
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(data)
    print(f"wrote {out.relative_to(ROOT)}")
