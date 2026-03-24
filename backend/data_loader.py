"""
Load and normalize ASRS CSV/JSON exports.
Each report is tagged with a location_confidence field:
  known     - ICAO/IATA found in structured fields
  inferred  - airport identifier extracted from narrative text
  anonymous - no location identifiable
"""

import json
import re
from pathlib import Path
from typing import Optional

import pandas as pd

DATA_DIR = Path(__file__).parent.parent / "data"

# Regex to detect ICAO (4-letter) or IATA (3-letter) airport codes in free text
_ICAO_RE = re.compile(r'\b([A-Z]{4})\b')
_IATA_RE = re.compile(r'\b([A-Z]{3})\b')


def _infer_airport_from_text(text: str, known_codes: set[str]) -> Optional[str]:
    """Return the first airport code found in free text, or None."""
    for m in _ICAO_RE.finditer(text or ""):
        if m.group(1) in known_codes:
            return m.group(1)
    for m in _IATA_RE.finditer(text or ""):
        if m.group(1) in known_codes:
            return m.group(1)
    return None


def _load_airport_codes() -> set[str]:
    airports_path = DATA_DIR / "airports.json"
    if not airports_path.exists():
        return set()
    with open(airports_path) as f:
        airports = json.load(f)
    codes = set()
    for a in airports:
        if a.get("icao"):
            codes.add(a["icao"].upper())
        if a.get("iata"):
            codes.add(a["iata"].upper())
    return codes


def load_reports(airport_code: Optional[str] = None) -> list[dict]:
    """
    Load all reports. If airport_code is given, load only that airport's data dir.
    Returns a list of normalized report dicts.
    """
    known_codes = _load_airport_codes()
    reports = []

    if airport_code:
        dirs = [DATA_DIR / airport_code.lower()]
    else:
        dirs = [d for d in DATA_DIR.iterdir() if d.is_dir()]

    for data_dir in dirs:
        for f in data_dir.glob("*.csv"):
            reports.extend(_parse_csv(f, known_codes))
        for f in data_dir.glob("*.json"):
            reports.extend(_parse_json(f, known_codes))

    return reports


def _parse_locale_reference(locale_ref: str) -> Optional[str]:
    """
    Parse ASRS 'Locale Reference' field.
    Examples: 'DFW.Airport' -> 'DFW', 'KLGA.Airport' -> 'KLGA', 'ZZZ.Airport' -> None (anonymized)
    """
    if not locale_ref:
        return None
    code = locale_ref.split(".")[0].strip().upper()
    # ZZZ / ZZZ1 / ZZZ2 are ASRS placeholders for anonymized airports
    if not code or code.startswith("ZZZ"):
        return None
    return code


def _tag_location(report: dict, known_codes: set[str]) -> dict:
    """Add location_confidence and resolved_airport fields to a report."""
    # ASRS DBOnline exports use 'Locale Reference' (e.g. 'DFW.Airport', 'ZZZ.Airport')
    locale = report.get("Locale Reference") or report.get("locale reference") or ""
    code = _parse_locale_reference(locale)
    if code and (code in known_codes or len(code) in (3, 4)):
        report["resolved_airport"] = code
        report["location_confidence"] = "known"
        return report

    # Fall back to narrative inference
    narrative = f"{report.get('Narrative', '')} {report.get('Synopsis', '')}"
    inferred = _infer_airport_from_text(narrative, known_codes)
    if inferred:
        report["resolved_airport"] = inferred
        report["location_confidence"] = "inferred"
    else:
        report["resolved_airport"] = None
        report["location_confidence"] = "anonymous"

    return report


def _parse_csv(path: Path, known_codes: set[str]) -> list[dict]:
    try:
        # ASRS DBOnline CSVs have a two-row header:
        #   Row 0: group labels  (Time, Place, Aircraft 1, …)
        #   Row 1: column names  (ACN, Date, Locale Reference, …)
        #   Row 2: blank separator row
        # We use header=1 to pick up row 1 as column names, then drop the blank row.
        df = pd.read_csv(path, header=1, dtype=str).fillna("")
        # Drop blank separator rows (all columns empty or whitespace)
        df = df[df.apply(lambda r: r.str.strip().ne("").any(), axis=1)]
        records = df.to_dict(orient="records")
        return [_tag_location(r, known_codes) for r in records]
    except Exception as e:
        print(f"[data_loader] Failed to parse {path}: {e}")
        return []


def _parse_json(path: Path, known_codes: set[str]) -> list[dict]:
    try:
        with open(path) as f:
            data = json.load(f)
        if isinstance(data, list):
            return [_tag_location(r, known_codes) for r in data]
        return []
    except Exception as e:
        print(f"[data_loader] Failed to parse {path}: {e}")
        return []
