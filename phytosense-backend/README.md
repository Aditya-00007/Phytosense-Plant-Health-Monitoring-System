# PhytoSense AI Backend (Python / FastAPI)

Separate Python AI backend for the `phytosense-app` React Native (Expo) frontend.
Currently implements **Phase 1: Plant Diagnosis (`POST /predict`)**; see [PLAN.md](./PLAN.md) for the full multi-phase roadmap.

## Setup & Run

On Windows, run the PowerShell script named `run.ps1` in this folder. It creates
a separate `.venv311` with Python 3.11, installs the backend and TensorFlow
dependencies, then starts the API. The existing `.venv` is left untouched.

```powershell
cd phytosense-backend
.\run.ps1
```

- Interactive Swagger docs: `http://localhost:8000/docs`
- Health check: `GET http://localhost:8000/health`
- Plant diagnosis: `POST http://localhost:8000/predict` (`image`, `crop`, `lat`, `lon`)

## Optional AI Configuration

Put local secrets in `.env.local` in this folder (it overrides `.env` and is ignored by Git):
- `GROQ_API_KEY`: enables tomato/non-tomato image checks and language-aware explanations. If Groq is unavailable, local diagnosis continues and the result is marked for review.
- `MODEL_PATH`: optional disease model path. Disease, pest and nutrient models are discovered from `models/` automatically.
- Trained `.keras` files require TensorFlow; model loading errors are reported instead of silently substituting color heuristics.

## Run Tests

```bash
pytest
```
