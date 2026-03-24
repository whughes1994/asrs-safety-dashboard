"""
Resolve within-airport location context from ASRS report fields.
Maps flight phase and narrative keywords to a coarse zone on the airport diagram:
  runway, taxiway, ramp, approach, departure, airborne
"""

import re
from typing import Optional

# Runway identifier pattern e.g. "Runway 22L", "RWY 4R", "31"
_RWY_RE = re.compile(
    r'\b(?:runway|rwy)\s*([0-9]{1,2}[LRC]?)\b', re.IGNORECASE
)
# Taxiway identifier pattern e.g. "Taxiway Alpha", "TWY B"
_TWY_RE = re.compile(
    r'\b(?:taxiway|twy)\s*([A-Z0-9]{1,3})\b', re.IGNORECASE
)


def resolve_within_airport(report: dict) -> dict:
    """
    Add `airport_zone` and optional `runway_id` / `taxiway_id` to a report.
    These drive marker placement on the airport diagram view.
    """
    phase = (report.get("Flight Phase") or "").lower()
    narrative = f"{report.get('Narrative', '')} {report.get('Synopsis', '')}"

    runway_id = _extract_runway(narrative)
    taxiway_id = _extract_taxiway(narrative)
    zone = _classify_zone(phase, narrative, runway_id, taxiway_id)

    report["airport_zone"] = zone
    if runway_id:
        report["runway_id"] = runway_id
    if taxiway_id:
        report["taxiway_id"] = taxiway_id

    return report


def _extract_runway(text: str) -> Optional[str]:
    m = _RWY_RE.search(text)
    return m.group(1).upper() if m else None


def _extract_taxiway(text: str) -> Optional[str]:
    m = _TWY_RE.search(text)
    return m.group(1).upper() if m else None


def _classify_zone(
    phase: str,
    narrative: str,
    runway_id: Optional[str],
    taxiway_id: Optional[str],
) -> str:
    if any(k in phase for k in ("taxi", "ramp", "pushback", "gate")):
        return "taxiway" if taxiway_id else "ramp"
    if any(k in phase for k in ("takeoff", "landing", "departure", "roll")):
        return "runway"
    if any(k in phase for k in ("approach", "final")):
        return "approach"
    if any(k in phase for k in ("climb", "cruise", "descent", "en route")):
        return "airborne"

    # Fall back to narrative keyword scan
    narr = narrative.lower()
    if taxiway_id or any(k in narr for k in ("taxiway", "twy", "ramp", "pushback")):
        return "taxiway"
    if runway_id or any(k in narr for k in ("runway", "rwy", "threshold", "touchdown")):
        return "runway"
    if any(k in narr for k in ("final approach", "localizer", "ils", "glideslope")):
        return "approach"

    return "unknown"
