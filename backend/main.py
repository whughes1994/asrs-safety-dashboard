"""
ASRS Safety Dashboard — FastAPI backend
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from data_loader import load_reports
from location_resolver import resolve_within_airport
from ai_analysis import analyze, generate_brief

load_dotenv()

app = FastAPI(title="ASRS Safety Dashboard", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve frontend
FRONTEND_DIR = Path(__file__).parent.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/app", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")

# ---------------------------------------------------------------------------
# In-memory cache (loaded on first request per airport)
# ---------------------------------------------------------------------------
_cache: dict[str, list[dict]] = {}


def _get_reports(airport_code: Optional[str]) -> list[dict]:
    key = airport_code or "__all__"
    if key not in _cache:
        reports = load_reports(airport_code)
        reports = [resolve_within_airport(r) for r in reports]
        _cache[key] = reports
    return _cache[key]


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/airports")
def list_airports():
    """Return airports that have data loaded in the data/ directory."""
    data_dir = Path(__file__).parent.parent / "data"
    airports = []
    airports_meta: dict[str, dict] = {}

    meta_path = data_dir / "airports.json"
    if meta_path.exists():
        import json
        with open(meta_path) as f:
            for a in json.load(f):
                code = (a.get("icao") or a.get("iata") or "").upper()
                if code:
                    airports_meta[code] = a

    for d in data_dir.iterdir():
        if d.is_dir() and list(d.glob("*.csv")) + list(d.glob("*.json")):
            code = d.name.upper()
            entry = airports_meta.get(code, {"icao": code, "name": code})
            entry["code"] = code
            airports.append(entry)

    return {"airports": airports}


@app.get("/api/reports/{airport_code}")
def get_reports(
    airport_code: str,
    phase: Optional[str] = Query(None),
    problem: Optional[str] = Query(None),
    anomaly: Optional[str] = Query(None),
    confidence: Optional[str] = Query(None, description="known | inferred | anonymous"),
    q: Optional[str] = Query(None, description="Full-text search"),
    limit: int = Query(200, le=1000),
    offset: int = Query(0),
):
    reports = _get_reports(airport_code)

    if phase:
        reports = [r for r in reports if phase.lower() in (r.get("Flight Phase") or "").lower()]
    if problem:
        reports = [r for r in reports if problem.lower() in (r.get("Primary Problem") or "").lower()]
    if anomaly:
        reports = [r for r in reports if anomaly.lower() in (r.get("Anomaly") or "").lower()]
    if confidence:
        reports = [r for r in reports if r.get("location_confidence") == confidence]
    if q:
        q_lower = q.lower()
        reports = [
            r for r in reports
            if q_lower in (r.get("Narrative") or "").lower()
            or q_lower in (r.get("Synopsis") or "").lower()
            or q_lower in str(r.get("ACN", "")).lower()
        ]

    total = len(reports)
    page = reports[offset: offset + limit]
    return {"total": total, "offset": offset, "limit": limit, "reports": page}


@app.get("/api/reports/{airport_code}/located")
def get_located_reports(airport_code: str):
    """Reports with known or inferred location — used for map view."""
    reports = _get_reports(airport_code)
    located = [r for r in reports if r.get("location_confidence") in ("known", "inferred")]
    return {"total": len(located), "reports": located}


@app.get("/api/reports/{airport_code}/anonymous")
def get_anonymous_reports(airport_code: str):
    """Reports with no location — used for analytics view."""
    reports = _get_reports(airport_code)
    anon = [r for r in reports if r.get("location_confidence") == "anonymous"]
    return {"total": len(anon), "reports": anon}


class AIRequest(BaseModel):
    prompt: str
    located_only: bool = False


@app.post("/api/ai/{airport_code}")
async def ai_analysis(airport_code: str, body: AIRequest):
    reports = _get_reports(airport_code)
    if body.located_only:
        reports = [r for r in reports if r.get("location_confidence") in ("known", "inferred")]
    if not reports:
        raise HTTPException(status_code=404, detail="No reports found for this airport")
    try:
        text = await analyze(reports, body.prompt, airport_code)
        return {"result": text}
    except ValueError as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/ai/{airport_code}/brief")
async def safety_brief(airport_code: str):
    reports = _get_reports(airport_code)
    if not reports:
        raise HTTPException(status_code=404, detail="No reports found for this airport")
    try:
        text = await generate_brief(reports, airport_code)
        return {"result": text}
    except ValueError as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/stats/{airport_code}")
def get_stats(airport_code: str):
    """Aggregate counts for overview cards."""
    from collections import Counter
    reports = _get_reports(airport_code)

    phase_counts = Counter(r.get("Flight Phase", "Unknown") for r in reports)
    problem_counts = Counter(r.get("Primary Problem", "Unknown") for r in reports)
    anomaly_counts = Counter(r.get("Anomaly", "Unknown") for r in reports)
    hf_counts = Counter(r.get("Human Factors", "Unknown") for r in reports)
    confidence_counts = Counter(r.get("location_confidence", "anonymous") for r in reports)

    return {
        "total": len(reports),
        "by_phase": dict(phase_counts.most_common(10)),
        "by_problem": dict(problem_counts.most_common(10)),
        "by_anomaly": dict(anomaly_counts.most_common(10)),
        "by_human_factor": dict(hf_counts.most_common(10)),
        "by_location_confidence": dict(confidence_counts),
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
