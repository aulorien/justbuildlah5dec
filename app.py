"""TimeWalk: FastAPI backend serving the static app and /api routes."""
import logging
import os
from pathlib import Path
from typing import List

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

from schemas import (
    AskRequest,
    AskResponse,
    ConfigResponse,
    DialogueSet,
    FeedbackRequest,
    LocateResponse,
    Scene,
    Trail,
)
from services import gemini_service, scene_service

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("timewalk")

STATIC = Path(__file__).resolve().parent / "static"
app = FastAPI(title="TimeWalk", version="0.1.0")
FEEDBACK: List[dict] = []


@app.middleware("http")
async def no_stale_frontend(request, call_next):
    # Make browsers revalidate HTML/JS/CSS on every load, so a new deploy is
    # picked up immediately instead of running cached old code.
    response = await call_next(request)
    path = request.url.path
    if path == "/" or path.endswith((".html", ".js", ".css")):
        response.headers["Cache-Control"] = "no-cache"
    return response


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/config", response_model=ConfigResponse)
def config():
    # Maps browser keys are public by design; restrict them by HTTP referrer.
    return ConfigResponse(maps_api_key=os.getenv("MAPS_API_KEY", ""), ai_live=gemini_service.is_live())


@app.get("/api/scenes", response_model=List[Scene])
def list_scenes():
    return scene_service.scenes()


@app.get("/api/scenes/{scene_id}", response_model=Scene)
def get_scene(scene_id: str):
    scene = scene_service.get_scene(scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="scene not found")
    return scene


@app.get("/api/locate", response_model=LocateResponse)
def locate(lat: float = Query(..., ge=-90, le=90), lng: float = Query(..., ge=-180, le=180)):
    return scene_service.locate(lat, lng)


@app.get("/api/trails", response_model=List[Trail])
def list_trails():
    return scene_service.trails()


@app.get("/api/scenes/{scene_id}/dialogue", response_model=DialogueSet)
def dialogue(scene_id: str, group: str = Query(..., min_length=1, max_length=64)):
    scene = scene_service.get_scene(scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="scene not found")
    return gemini_service.get_dialogue(scene_id, group, context=f"{scene.title}, {scene.era}. {scene.summary}")


@app.post("/api/ask", response_model=AskResponse)
def ask(req: AskRequest):
    scene = scene_service.get_scene(req.scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="scene not found")
    return gemini_service.ask_the_past(req.scene_id, req.question, context=f"{scene.title}, {scene.era}. {scene.summary}")


@app.post("/api/feedback")
def feedback(req: FeedbackRequest):
    payload = req.model_dump() if hasattr(req, "model_dump") else req.dict()
    FEEDBACK.append(payload)
    log.info("feedback: %s", payload)
    return {"ok": True}


@app.exception_handler(Exception)
async def unhandled(_, exc):
    log.exception("unhandled error: %s", exc)
    return JSONResponse(status_code=500, content={"error": "internal_error"})


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")


app.mount("/", StaticFiles(directory=STATIC), name="static")
