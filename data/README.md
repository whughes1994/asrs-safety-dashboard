# Adding Airport Data

Place ASRS export files in a subdirectory named after the airport's IATA or ICAO code (lowercase).

## Steps

1. Go to [NASA ASRS DBOnline](https://asrs.arc.nasa.gov/search/database.html)
2. Filter by airport/facility and date range, then export as CSV
3. Drop the CSV file into `data/<airport_code>/` (e.g. `data/lga/lga_2023_2025.csv`)
4. Restart the backend — data is loaded automatically on first request

## Supported columns

The loader handles ASRS DBOnline CSV exports directly. Key fields used:

| Column | Description |
|---|---|
| `ACN` | ASRS Report Number |
| `Date` | YYYYMM format |
| `Flight Phase` | Phase of flight |
| `Anomaly` | Event category |
| `Primary Problem` | Root cause |
| `Human Factors` | Contributing human factors |
| `Synopsis` | Short summary |
| `Narrative` | Full report text |
| `Airport` / `Facility` | Location (if present — often anonymized) |

## Location confidence

Each report is automatically tagged:
- **known** — airport code found in structured fields
- **inferred** — airport code extracted from narrative text
- **anonymous** — no location identifiable (analytics-only view)
