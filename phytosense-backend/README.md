---
title: PhytoSense AI Backend
emoji: 🌱
colorFrom: green
colorTo: emerald
sdk: docker
app_port: 7860
---

# PhytoSense AI Backend (Python / FastAPI)

FastAPI inference & agronomy backend for the `phytosense-app` React Native (Expo) frontend.

## Local Setup & Run

On Windows, run `run.ps1` in this folder. It verifies/creates `.venv` with Python 3.11, installs dependencies if needed, and starts Uvicorn on port `8000`:

```powershell
cd phytosense-backend
.\run.ps1
```

- Interactive Swagger docs: `http://localhost:8000/docs`
- Health check: `GET http://localhost:8000/health`
- Plant diagnosis: `POST http://localhost:8000/predict`

## Docker / Free Cloud Deployment

Ready for **Hugging Face Spaces (Docker, 16 GB RAM free, no card required)** or any Docker host:
- `Dockerfile` runs as non-root `user` (UID `1000`), listens on `${PORT:-7860}`, and preloads `disease.keras`, `pest.keras`, and `nutrient.keras` at startup (`--workers 1`).
- Configure environment secrets from `.env.example` in your hosting platform's Variables / Secrets panel.
- Track `models/*.keras` via Git LFS (`.gitattributes` is already configured).
