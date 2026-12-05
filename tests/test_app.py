import os
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ.pop("GEMINI_API_KEY", None)

from fastapi.testclient import TestClient  # noqa: E402

import app as app_module  # noqa: E402
from services import gemini_service  # noqa: E402

client = TestClient(app_module.app)


class TimeWalkTests(unittest.TestCase):
    def setUp(self):
        gemini_service.clear_cache()

    def test_health(self):
        r = client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {"status": "ok"})

    def test_index_served(self):
        r = client.get("/")
        self.assertEqual(r.status_code, 200)
        self.assertIn("TimeWalk", r.text)

    def test_config(self):
        r = client.get("/api/config")
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.json()["ai_live"])

    def test_scenes(self):
        r = client.get("/api/scenes")
        ids = {s["id"] for s in r.json()}
        self.assertEqual(ids, {"padang-1963", "bukit-panjang-1942"})

    def test_scene_detail_and_404(self):
        self.assertEqual(client.get("/api/scenes/padang-1963").status_code, 200)
        r = client.get("/api/scenes/nope")
        self.assertEqual(r.status_code, 404)

    def test_locate_in_range(self):
        r = client.get("/api/locate", params={"lat": 1.2897, "lng": 103.8520})
        self.assertTrue(r.json()["in_range"])
        self.assertEqual(r.json()["scene_id"], "padang-1963")

    def test_locate_out_of_range(self):
        r = client.get("/api/locate", params={"lat": 1.3329, "lng": 103.7436})  # Jurong East
        body = r.json()
        self.assertFalse(body["in_range"])
        self.assertGreater(body["distance_m"], 1000)

    def test_locate_validation(self):
        self.assertEqual(client.get("/api/locate", params={"lat": 200, "lng": 0}).status_code, 422)

    def test_timeline_runs_past_to_today(self):
        for s in client.get("/api/scenes").json():
            marks = s["timeline"]
            self.assertIn(marks[0]["year"], s["era"])      # starts at the scene, not now
            self.assertEqual(marks[-1]["year"], "Today")

    def test_synthetic_speech_is_disclosed(self):
        s = client.get("/api/scenes/padang-1963").json()
        self.assertIn("AI voice", s["audio_note"])

    def test_frontend_not_cached_stale(self):
        self.assertEqual(client.get("/js/scene.js").headers.get("cache-control"), "no-cache")
        self.assertEqual(client.get("/").headers.get("cache-control"), "no-cache")

    def test_trails(self):
        r = client.get("/api/trails")
        self.assertEqual(r.json()[0]["scene_ids"], ["padang-1963", "bukit-panjang-1942"])

    def test_dialogue_mock(self):
        r = client.get("/api/scenes/padang-1963/dialogue", params={"group": "listeners-1"})
        body = r.json()
        self.assertEqual(body["source"], "mock")
        self.assertEqual(body["label"], "imagined")
        self.assertGreater(len(body["lines"]), 0)

    def test_dialogue_live_failure_falls_back(self):
        broken = mock.Mock()
        broken.models.generate_content.side_effect = RuntimeError("429 rate limited")
        with mock.patch.object(gemini_service, "_client", return_value=broken):
            r = client.get("/api/scenes/bukit-panjang-1942/dialogue", params={"group": "section-1"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["source"], "fallback")

    def test_dialogue_live_success(self):
        fake = mock.Mock()
        fake.models.generate_content.return_value = mock.Mock(
            text='{"lines":[{"speaker":"A","text":"Hello"}]}'
        )
        with mock.patch.object(gemini_service, "_client", return_value=fake):
            r = client.get("/api/scenes/padang-1963/dialogue", params={"group": "listeners-2"})
        self.assertEqual(r.json()["source"], "gemini")
        self.assertEqual(r.json()["lines"][0]["text"], "Hello")

    def test_dialogue_unknown_scene(self):
        r = client.get("/api/scenes/nope/dialogue", params={"group": "x"})
        self.assertEqual(r.status_code, 404)

    def test_ask(self):
        r = client.post("/api/ask", json={"scene_id": "padang-1963", "question": "What happened here?"})
        self.assertEqual(r.status_code, 200)
        self.assertIn("1963", r.json()["answer"])

    def test_ask_validation(self):
        r = client.post("/api/ask", json={"scene_id": "padang-1963", "question": ""})
        self.assertEqual(r.status_code, 422)

    def test_feedback(self):
        self.assertEqual(client.post("/api/feedback", json={"rating": 5, "comment": "wow"}).status_code, 200)
        self.assertEqual(client.post("/api/feedback", json={"rating": 9}).status_code, 422)

    def test_gemini_isolation(self):
        """Guardrail: no Gemini SDK or key reference outside gemini_service.py."""
        allowed = {ROOT / "services" / "gemini_service.py"}
        offenders = []
        for p in ROOT.rglob("*"):
            if p.suffix not in {".py", ".js", ".html"} or ".venv" in p.parts or "tests" in p.parts:
                continue
            if p in allowed:
                continue
            text = p.read_text(encoding="utf-8", errors="ignore")
            if "google.genai" in text or "from google import genai" in text or "GEMINI_API_KEY" in text:
                offenders.append(str(p.relative_to(ROOT)))
        self.assertEqual(offenders, [])



    def test_synthesize_voice_mock_returns_none(self):
        self.assertIsNone(gemini_service.synthesize_voice("Hello Singapore"))

    def test_synthesize_voice_live_success(self):
        part = mock.Mock(inline_data=mock.Mock(data=b"RIFFWAVEBYTES"))
        resp = mock.Mock(candidates=[mock.Mock(content=mock.Mock(parts=[part]))])
        fake = mock.Mock()
        fake.models.generate_content.return_value = resp
        with mock.patch.object(gemini_service, "_client", return_value=fake):
            out = gemini_service.synthesize_voice("Test line", voice="Puck")
        self.assertEqual(out, b"RIFFWAVEBYTES")

    def test_pre_generated_assets_exist(self):
        assets = ROOT / "static" / "assets"
        for sid in ("padang-1963", "bukit-panjang-1942"):
            self.assertTrue((assets / sid / "dialogue.json").exists(), f"Missing dialogue.json for {sid}")
            self.assertTrue((assets / sid / "dome.png").exists(), f"Missing dome.png for {sid}")
        self.assertTrue((assets / "bukit-panjang-1942" / "voices" / "narration.wav").exists())
        self.assertTrue((assets / "padang-1963" / "voices" / "speech.wav").exists())


if __name__ == "__main__":
    unittest.main()
