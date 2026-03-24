#!/usr/bin/env python3
"""
import_asrs.py — Convert a raw ASRS DBOnline CSV export to normalized JSON.

Usage:
    python scripts/import_asrs.py myexport.csv          # looks in data/ by default
    python scripts/import_asrs.py /full/path/to/file.csv

Output:
    data/export.json  (normalized, location-tagged records)
"""

import argparse
import json
import sys
from pathlib import Path

# Make backend modules importable
sys.path.insert(0, str(Path(__file__).parent.parent / "backend"))

import pandas as pd
from data_loader import _tag_location, _load_airport_codes
from location_resolver import resolve_within_airport


def main():
    parser = argparse.ArgumentParser(description="Import ASRS CSV export")
    parser.add_argument("csv_path", help="Path to ASRS CSV file")
    parser.add_argument("--out-dir", help="Override output directory (default: data/)")
    args = parser.parse_args()

    DATA_DIR = Path(__file__).parent.parent / "data"
    csv_path = Path(args.csv_path)
    if not csv_path.exists():
        csv_path = DATA_DIR / csv_path.name
    if not csv_path.exists():
        print(f"Error: file not found: {args.csv_path} (also checked data/{Path(args.csv_path).name})")
        sys.exit(1)

    out_dir = Path(args.out_dir) if args.out_dir else DATA_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"Loading {csv_path.name}…")
    df = pd.read_csv(csv_path, dtype=str).fillna("")
    records = df.to_dict(orient="records")
    print(f"  {len(records)} records loaded")

    known_codes = _load_airport_codes()
    tagged = [_tag_location(r, known_codes) for r in records]
    resolved = [resolve_within_airport(r) for r in tagged]

    conf_counts: dict[str, int] = {}
    airport_counts: dict[str, int] = {}
    for r in resolved:
        c = r.get("location_confidence", "anonymous")
        conf_counts[c] = conf_counts.get(c, 0) + 1
        ap = r.get("resolved_airport") or "anonymous"
        airport_counts[ap] = airport_counts.get(ap, 0) + 1
    print(f"  Location confidence: {conf_counts}")
    print(f"  Airports found: {dict(sorted(airport_counts.items(), key=lambda x: -x[1]))}")

    out_path = out_dir / (csv_path.stem + ".json")
    with open(out_path, "w") as f:
        json.dump(resolved, f, indent=2)
    print(f"  Saved → {out_path}")


if __name__ == "__main__":
    main()
