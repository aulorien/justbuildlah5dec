# GEMINI.md: context for AI agents working on TimeWalk

Read this before making any change. These rules are fixed. If one blocks you, stop and ask the human. Don't work around it.

## What TimeWalk is
A history app for Singapore. You walk through a place and see and hear what it was like at a key moment: the people as 3D figures you can walk around, their (imagined) conversations, and the recorded words of the time. A dated timeline slides you from that moment to Today.

v0.1 is a **pitch demo on a laptop**. The walk is simulated with Google Street View. Two scenes, one trail:
1. **Merdeka at the Padang**, 31 Aug 1963 (`padang-1963`)
2. **The Last Stand at Pasir Panjang**, Feb 1942 (`pasir-panjang-1942`), at Bukit Chandu

Flow: Loading → Permissions → simulated walk on the map → Go live → Padang → Trails → Pasir Panjang (content note first) → feedback.

## Hard rules (guardrails)
1. **Gemini isolation.** All Gemini SDK calls, prompts and `GEMINI_API_KEY` references live ONLY in `services/gemini_service.py`. Pydantic models live in `schemas.py`. Scripts (e.g. `scripts/generate_assets.py`) must call `gemini_service` functions, never the SDK. `tests/test_app.py::test_gemini_isolation` enforces this.
2. **Always works without a key.** Every `gemini_service` function returns valid content: live → on error or no key, deterministic mock (`source: "mock"` or `"fallback"`). Results are cached in memory. Never let an AI failure reach the UI as an error.
3. **Backend:** Python 3.11 + FastAPI (`app.py`). Code must also run on Python 3.9 (the maintainer's Mac), so use `Optional[...]` and `List[...]`, not `X | Y`.
4. **Frontend:** plain HTML/CSS/JS in `static/`, **A-Frame 1.8.0** + Tailwind CDN, **no build step**, no npm.
5. **Relative `/api/...` paths only.** Never `localhost` or a hardcoded origin.
6. **No `alert()`, `confirm()`, `prompt()`.** Use `UI.toast()` or the in-page modals.
7. **No secrets in the repo.** Keys go in `.env` (git-ignored) or Cloud Run env vars / Secret Manager. `MAPS_API_KEY` is a browser key (public by design, restrict by referrer) served via `/api/config`.
8. **Tests must pass before every commit:** `python3 -m unittest discover -s tests -v`. Add tests for new routes, with AI calls mocked.
9. **Never write Lee Kuan Yew's words.** The 1963 speech captions come word for word from a verified public source (National Archives of Singapore), checked by a human. Never generate, paraphrase or "reconstruct" them.
9a. **Real people's voices.** Never imitate or clone a real person's voice. A *generic* prebuilt TTS voice reading a verified transcript is allowed ONLY when disclosed: set the scene's `audio_note` (shown as an "AI voice" badge and "Recorded words · AI voice" on the captions). Never label synthetic audio `recorded`. Decision by the maintainer, 5 Dec 2026: the Padang `speech.wav` stays as a disclosed AI reading. Don't add new audio of real people without asking.
10. **Label everything.** Every caption and voice is `recorded` (real words), `reconstructed` (based on sources) or `imagined` (plausible chatter). Keep these honest.
11. **Respectful war content.** Pasir Panjang: no gore, no slurs, keep the content note.

## Decisions already made (don't revisit without asking)
| Decision | Why |
|---|---|
| Street View simulation instead of live AR in v0.1 | Not on-site yet; pitching from a laptop |
| Future live AR = **Android Chrome WebXR only** | iPhone Safari has no WebXR AR |
| Cloud Anchors, Geospatial API, Augmented Images, Scene Semantics = **roadmap only** | Native ARCore features, not reachable from a web app |
| A-Frame 1.8.0 over Three.js r128 | r128 lacks the newer WebXR AR features we'll need later |
| No zoom | WebXR controls the field of view in live AR |
| Record = tap to start/stop; no photo button | Browsers can't write to the camera roll; saves via share sheet or download |
| AI routes return 200 + `source: "fallback"` on failure | The demo must never break mid-pitch |
| Model name from `GEMINI_MODEL` env var | Use whatever model the key has access to |
| Mouse drag = finger (grab-style, light momentum) | Pitch is on a laptop |
| Timeline runs scene year → key dates → Today, snaps to dates | It must never start from "Now" |
| Same assets repeat; no per-visit generation | Brief: the Chinatown crowd stays the same each visit |

## Where things are
```
app.py                     routes: /health, /api/config, /api/scenes[/{id}], /api/locate,
                           /api/trails, /api/scenes/{id}/dialogue, /api/ask, /api/feedback
schemas.py                 all Pydantic models
services/gemini_service.py get_dialogue, ask_the_past, generate_dome_image (+ mocks, cache)
services/scene_service.py  loads data/scenes.json, geofence (haversine)
data/scenes.json           THE content file: figures (bearing/distance from viewer), audio
                           sources, captions, timeline dates, trails
scripts/generate_assets.py offline generation → static/assets/<scene-id>/
static/js/scene.js         Street View + A-Frame sync, figures, overhearing, timeline clock
static/js/audio.js         procedural ambience + browser speech (placeholder voices)
static/js/app.js           screen flow, trails, controls
static/js/capture.js       video recording (tab capture on desktop Chrome)
```
Figure placement: `bearing_deg` (0 = north, clockwise) and `distance_m` from the scene's starting point. World axes: +x east, -z north.

## Placeholders to replace (priority order)
1. **Overheard dialogue → pre-generated JSON.** Generate the lines once via `gemini_service.get_dialogue` and commit them (e.g. `static/assets/<scene>/dialogue.json`, or into `data/scenes.json`). The demo must not depend on a live call.
2. **Voices → Gemini TTS.** Add `synthesize_voice(text, voice) -> Optional[bytes]` to `gemini_service.py` (mock returns `None`). Generate one audio file per line into `static/assets/<scene>/voices/`. Then change `static/js/audio.js` / `scene.js` to play those files from each group's position (Web Audio `PannerNode`), keeping `Sound.say()` as the fallback.
3. **Pasir Panjang narration → TTS**, labelled `reconstructed`. The old narration.wav was deleted when the scene moved from Bukit Panjang (it named the wrong place); regenerate it from the new captions.
4. **360° "Then" backgrounds.** `generate_dome_image()` exists. Add a dome to the A-Frame scene that fades in as the timeline moves toward the scene's year. The Street View "Now" layer stays.
5. **1963 speech transcript.** Find the public NAS source and give it to the human to check. Insert it word for word into `captions.speech` in `data/scenes.json` with `t` timings. Never invent text.
6. Ambient audio: Gemini can't make sound effects. Use CC0 recordings (credit them in README) or Lyria on Vertex AI for music. `audio.js` currently synthesises ambience.
7. Not now: real 3D characters (keep the low-poly placeholders), live AR.

## Running
```bash
pip install -r requirements.txt
cp .env.example .env      # GEMINI_API_KEY, GEMINI_MODEL, MAPS_API_KEY
uvicorn app:app --host 0.0.0.0 --port 8080
python3 -m unittest discover -s tests -v
python3 scripts/generate_assets.py
```
After editing `data/scenes.json`, restart the server (scene data is cached), or run with `--reload`.

## Working agreement
- GitHub (`aulorien/justbuildlah5dec`) is the single source of truth. Pull before you start, and commit small, described changes.
- Another agent (Claude) also works on this repo. Don't rewrite files wholesale when a targeted edit will do.
- Check new UI on a phone-sized viewport (375×812) and a laptop.
