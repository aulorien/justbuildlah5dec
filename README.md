# TimeWalk

Walk through Singapore's past where it happened. Point your phone and the people of 1942 or 1963 appear around you. Walk between them, overhear them, and slide between **Then** and **Now**.

Built for **JustBuildLah** (Singapore). Runs on **Google Cloud Run**.

> v0.1 is a demo: the walk is simulated with Google Street View at two sites. Live Android WebXR AR is the next step.

## Scenes
| Scene | Era | What you get |
|---|---|---|
| Merdeka at the Padang | 31 Aug 1963 | Crowd, stage, speech captions (transcript pending from National Archives of Singapore) |
| The Last Stand at Pasir Panjang | Feb 1942 | Malay Regiment soldiers dug in on the ridge at Bukit Chandu, battlefield ambience, content note |

Every voice and caption carries a label: **Recorded** (real words), **Reconstructed** (based on sources) or **Imagined** (what people might have said).

## How it works
- **Now layer:** Google Street View panorama (drag or move your phone, tap arrows to walk)
- **Then layer:** A-Frame 1.8.0 scene with low-poly figures, kept in sync with the Street View camera's heading, pitch and position, so you can walk around and between them
- **Then ↔ Now slider:** fades the figures and puts an archival filter on the present
- **Overhearing:** face a group within ~15 m and their (imagined) conversation appears and is spoken
- **Ask the past:** questions answered by Gemini with Google Search grounding
- **Gemini isolation:** all AI code lives in `services/gemini_service.py`. Without a key, it returns built-in mock content and the app still works end to end. A test enforces this.

## Run locally
```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # add GEMINI_API_KEY and MAPS_API_KEY
uvicorn app:app --host 0.0.0.0 --port 8080
```
Open http://localhost:8080. Without `MAPS_API_KEY` you get a plain backdrop instead of Street View.

## Tests
```bash
python3 -m unittest discover -s tests -v
```

## Deploy to Cloud Run
```bash
gcloud run deploy timewalk --source . --region asia-southeast1 --allow-unauthenticated \
  --set-env-vars MAPS_API_KEY=YOUR_BROWSER_KEY,GEMINI_MODEL=gemini-flash-latest \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest --min-instances 1
```
Restrict the Maps key by HTTP referrer to your Cloud Run URL. Store the Gemini key in Secret Manager.

## Layout
```
app.py                     FastAPI: static files, /health, /api/*
schemas.py                 Pydantic models
services/gemini_service.py the only Gemini code (mock + cache + live)
services/scene_service.py  scene data + geofencing
data/scenes.json           editable scene content (figures, captions, trails)
scripts/generate_assets.py offline image generation via gemini_service
static/                    index.html, css, js (no build step)
```

## Roadmap
- Live AR on Android Chrome (WebXR `immersive-ar`, hit-test, light estimation, depth occlusion, camera-access recording)
- Verified 1963 speech transcript and archival audio
- Real 3D character models replacing the placeholders
- Native ARCore build for Geospatial API and Cloud Anchors

## License
See LICENSE.
