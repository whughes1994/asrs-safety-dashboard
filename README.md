# ASRS Safety Intelligence Dashboard

A multi-airport aviation safety dashboard for analyzing [NASA ASRS](https://asrs.arc.nasa.gov/) (Aviation Safety Reporting System) reports.

## Features

### Map View — Located Reports
- **Geographic map**: Airport markers sized and color-coded by incident density and dominant category
- **Airport diagram**: Zoom into any airport to see individual incidents overlaid on an OpenStreetMap airport diagram, categorized by flight phase and zone (runway, taxiway, ramp, approach)

### Analytics View — Anonymous Reports
- Monthly trend charts, flight phase and human factors breakdowns
- Filterable records browser with full-text search
- **AI Analysis** powered by Claude — ask natural language questions across the full dataset, generate executive safety briefs, and deep-dive on individual reports

### Location Intelligence
Each report is automatically tagged with a location confidence level:
- **Known** — airport code found in structured fields
- **Inferred** — airport code extracted from narrative text
- **Anonymous** — no location identifiable (analytics-only)

## Getting Started

### 1. Clone and install dependencies

```bash
git clone https://github.com/whughes1994/asrs-safety-dashboard.git
cd asrs-safety-dashboard
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env and add your Anthropic API key
```

### 3. Add airport data

Download a CSV export from [NASA ASRS DBOnline](https://asrs.arc.nasa.gov/search/database.html) and place it in `data/<airport_code>/`:

```bash
# Example for LGA
mkdir -p data/lga
cp ~/Downloads/asrs_lga_export.csv data/lga/

# Or use the import script to pre-process and normalize:
python scripts/import_asrs.py ~/Downloads/asrs_lga_export.csv --airport LGA
```

See [data/README.md](data/README.md) for details on supported columns and format.

### 4. Run the backend

```bash
cd backend
python main.py
# API available at http://localhost:8000
# Dashboard at http://localhost:8000/app
```

## API Reference

| Endpoint | Description |
|---|---|
| `GET /api/airports` | List airports with loaded data |
| `GET /api/reports/{airport}` | Paginated, filterable reports |
| `GET /api/reports/{airport}/located` | Reports with known/inferred location (map view) |
| `GET /api/reports/{airport}/anonymous` | Reports with no location (analytics view) |
| `GET /api/stats/{airport}` | Aggregate counts for overview cards |
| `POST /api/ai/{airport}` | Claude AI analysis |
| `POST /api/ai/{airport}/brief` | Auto-generate executive safety brief |

## Project Structure

```
asrs-safety-dashboard/
├── backend/
│   ├── main.py               # FastAPI app
│   ├── data_loader.py        # ASRS CSV parsing + location tagging
│   ├── location_resolver.py  # Within-airport zone extraction
│   ├── ai_analysis.py        # Claude API integration
│   └── requirements.txt
├── frontend/
│   ├── index.html            # Dashboard UI
│   ├── js/
│   │   ├── map_view.js       # Leaflet geographic + airport diagram
│   │   └── analytics_view.js # Charts + AI panel
│   └── css/style.css
├── data/
│   ├── airports.json         # Airport metadata (ICAO, coords)
│   ├── lga/                  # LGA ASRS exports go here
│   └── README.md
└── scripts/
    └── import_asrs.py        # Pre-process ASRS CSV exports
```

## Data Source

Reports are sourced from the [NASA Aviation Safety Reporting System (ASRS)](https://asrs.arc.nasa.gov/). ASRS reports are voluntarily submitted and anonymized — location information is often omitted or generalized.
