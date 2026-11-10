from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from app.auth import router as auth_router

app = FastAPI(title="Project Management MVP")

app.include_router(auth_router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


base_dir = Path(__file__).resolve().parent.parent
frontend_out_dir = base_dir.parent / "frontend" / "out"
static_dir = frontend_out_dir if frontend_out_dir.exists() else base_dir / "static"

if static_dir.exists():
    app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="static")
