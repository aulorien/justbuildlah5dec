# TimeWalk VR — AI History Explorer

Open-source WebXR History VR app built for **JustBuildLah (Singapore)** using **A-Frame 1.8.0**, **FastAPI**, and the **Google GenAI SDK (`google-genai`)**.

## Features
- **WebXR 3D/VR Ready:** Works in any desktop/mobile browser or VR headset (Meta Quest, etc.) via A-Frame.
- **Instant Historical Presets:** Explore *Singapore River (1965)*, *Roman Forum (44 BCE)*, and *Apollo 11 Tranquility Base (1969)* out of the box.
- **Prompt-to-VR World Generation:** Type any historical era and Gemini generates a 3D scene with structures and interactive historical figures.
- **In-Character AI Conversations + Voice:** Click any figure in 3D/VR to ask questions and hear spoken responses.

## Local & Cloud Shell Setup
```bash
pip install -r requirements.txt
export GEMINI_API_KEY="your_api_key"
uvicorn app:app --reload --port 8080
```

## Run Tests
```bash
python3 -m unittest discover -s tests -v
```

## Deploy to Google Cloud Run (Singapore)
```bash
chmod +x deploy.sh
export GEMINI_API_KEY="your_api_key"
./deploy.sh history-vr-app
```

## License
MIT
