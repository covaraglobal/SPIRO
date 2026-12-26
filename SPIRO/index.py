"""Vercel entry point. Locally, keep using: uvicorn app.main:app --app-dir backend"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "backend"))
from app.main import app  # noqa: E402,F401
