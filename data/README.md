# Adding ASRS Data

Drop ASRS export files directly into this `data/` directory — no subfolders needed.
The airport for each report is determined automatically from the `Locale Reference` field in the export.

## Steps

1. Go to [NASA ASRS DBOnline](https://asrs.arc.nasa.gov/search/database.html)
2. Filter by date range, anomaly type, etc., then export as CSV
3. Drop the CSV into `data/` (e.g. `data/asrs_2024_2025.csv`)
4. Restart the backend — data loads automatically on first request

Optionally pre-process to JSON (faster loading, shows airport breakdown):
```bash
python scripts/import_asrs.py data/asrs_2024_2025.csv
```

## Location confidence

Each report is automatically tagged:
- **known** — `Locale Reference` contains a real airport code (e.g. `DFW.Airport`)
- **inferred** — airport code extracted from narrative/synopsis text
- **anonymous** — `Locale Reference` is `ZZZ.Airport` (ASRS anonymization placeholder) and no code found in text

## Supported columns (ASRS DBOnline CSV format)

| Column | Description |
|---|---|
| `ACN` | ASRS Report Number |
| `Date` | YYYYMM format |
| `Locale Reference` | Location e.g. `DFW.Airport`, `ZZZ.Airport` |
| `State Reference` | US state or `US` if anonymized |
| `Flight Phase` | Phase of flight |
| `Anomaly` | Event category |
| `Primary Problem` | Root cause |
| `Human Factors` | Contributing human factors |
| `Synopsis` | Short summary |
| `Narrative` | Full report text |
