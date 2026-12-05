"""Offline asset generation. Calls gemini_service only (guardrail).

Usage: python3 scripts/generate_assets.py
Writes static/assets/<scene>/dialogue.json, voices/*.wav, and dome.png when a
Gemini key is set; otherwise prints what it would generate.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from services import gemini_service, scene_service  # noqa: E402

PROMPTS = {
    "padang-1963": "Equirectangular 360 photo, Padang Singapore 31 August 1963, City Hall steps, dense crowd, flags, black and white archival look",
    "pasir-panjang-1942": "Equirectangular 360 photo, Bukit Chandu ridge at Pasir Panjang Singapore February 1942, jungle-covered hill, sea in the distance, distant smoke, archival look",
}


def pick_voice(speaker: str) -> str:
    if any(w in speaker.lower() for w in ("wife", "student", "she")):
        return "Leda"
    if any(w in speaker.lower() for w in ("uncle", "gunner", "sergeant")):
        return "Charon"
    return "Puck"


for scene in scene_service.scenes():
    scene_dir = ROOT / "static" / "assets" / scene.id
    scene_dir.mkdir(parents=True, exist_ok=True)

    # 1. Pre-generated overheard dialogue JSON
    groups = {}
    for src in scene.audio_sources:
        if not src.group:
            continue
        dset = gemini_service.get_dialogue(
            scene.id,
            src.group,
            context=f"{scene.title}, {scene.era}. {scene.summary}",
        )
        groups[src.group] = [{"speaker": l.speaker, "text": l.text} for l in dset.lines]

        # 2. Voice audio per line
        for idx, line in enumerate(dset.lines):
            audio_bytes = gemini_service.synthesize_voice(line.text, voice=pick_voice(line.speaker))
            voice_out = scene_dir / "voices" / f"{src.group}_{idx}.wav"
            if audio_bytes is None:
                print(f"[mock] {scene.id}: would write {voice_out.relative_to(ROOT)}")
            else:
                voice_out.parent.mkdir(parents=True, exist_ok=True)
                voice_out.write_bytes(audio_bytes)
                print(f"wrote {voice_out.relative_to(ROOT)}")

    dlg_out = scene_dir / "dialogue.json"
    dlg_out.write_text(
        json.dumps({"scene_id": scene.id, "label": "imagined", "groups": groups}, indent=2),
        encoding="utf-8",
    )
    print(f"wrote {dlg_out.relative_to(ROOT)}")

    # 3. Narration TTS for reconstructed captions (e.g. Pasir Panjang)
    if scene.caption_label == "reconstructed" and scene.captions:
        first_track = next(iter(scene.captions.values()))
        full_text = " ".join(c.text for c in first_track)
        nar_bytes = gemini_service.synthesize_voice(full_text, voice="Charon")
        nar_out = scene_dir / "voices" / "narration.wav"
        if nar_bytes is None:
            print(f"[mock] {scene.id}: would write {nar_out.relative_to(ROOT)}")
        else:
            nar_out.parent.mkdir(parents=True, exist_ok=True)
            nar_out.write_bytes(nar_bytes)
            print(f"wrote {nar_out.relative_to(ROOT)}")

    # 4. 360 dome image
    out = scene_dir / "dome.png"
    data = gemini_service.generate_dome_image(PROMPTS[scene.id])
    if data is None:
        print(f"[mock] {scene.id}: no key or call failed, would write {out.relative_to(ROOT)}")
        continue
    out.write_bytes(data)
    print(f"wrote {out.relative_to(ROOT)}")
