/**
 * map_view.js
 * Handles the two-level map:
 *   Level 1 — Geographic map: airport markers clustered and color-coded by dominant category
 *   Level 2 — Airport diagram: individual incident markers on OSM airport layer
 */

const CATEGORY_COLORS = {
  'Ground Conflict':    '#f07070',
  'Wake Turbulence':    '#e8c46a',
  'UAS':                '#5b9cf6',
  'Unstabilized':       '#b478f0',
  'ATC':                '#5de8b0',
  'Other':              '#6b7a99',
};

const ZONE_ICONS = {
  runway:   { color: '#f07070', symbol: '✈' },
  taxiway:  { color: '#e8c46a', symbol: '⬡' },
  ramp:     { color: '#5b9cf6', symbol: '◼' },
  approach: { color: '#b478f0', symbol: '▽' },
  airborne: { color: '#5de8b0', symbol: '◈' },
  unknown:  { color: '#6b7a99', symbol: '?' },
};

let geoMap = null;
let airportMap = null;
let currentAirport = null;

function categoryFromReport(r) {
  const a = (r.Anomaly || '').toLowerCase();
  if (a.includes('ground')) return 'Ground Conflict';
  if (a.includes('wake')) return 'Wake Turbulence';
  if (a.includes('uas') || a.includes('drone') || a.includes('airspace violation')) return 'UAS';
  if (a.includes('unstabilized')) return 'Unstabilized';
  if (a.includes('atc')) return 'ATC';
  return 'Other';
}

function dominantCategory(reports) {
  const counts = {};
  reports.forEach(r => {
    const c = categoryFromReport(r);
    counts[c] = (counts[c] || 0) + 1;
  });
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Other';
}

// ---------------------------------------------------------------------------
// Level 1 — Geographic map
// ---------------------------------------------------------------------------
async function initGeoMap(airports) {
  if (geoMap) { geoMap.remove(); geoMap = null; }

  geoMap = L.map('main-map', {
    center: [39.5, -98.35],
    zoom: 4,
    zoomControl: true,
  });

  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '© OpenStreetMap contributors © CARTO',
    subdomains: 'abcd',
    maxZoom: 19,
  }).addTo(geoMap);

  for (const airport of airports) {
    if (!airport.lat || !airport.lon) continue;

    // Fetch located reports for this airport to determine dominant category
    let reports = [];
    try {
      const res = await fetch(`/api/reports/${airport.code}/located`);
      const data = await res.json();
      reports = data.reports || [];
    } catch (_) {}

    const count = reports.length;
    if (count === 0) continue;

    const cat = dominantCategory(reports);
    const color = CATEGORY_COLORS[cat] || '#6b7a99';
    const radius = Math.min(6 + Math.sqrt(count) * 2, 30);

    const marker = L.circleMarker([airport.lat, airport.lon], {
      radius,
      fillColor: color,
      color: color,
      weight: 1.5,
      opacity: 0.9,
      fillOpacity: 0.45,
    }).addTo(geoMap);

    marker.bindTooltip(
      `<strong>${airport.name || airport.code}</strong><br>${count} located reports<br>Top: ${cat}`,
      { className: 'map-tooltip', sticky: true }
    );

    marker.on('click', () => loadAirportDiagram(airport, reports));
  }
}

// ---------------------------------------------------------------------------
// Level 2 — Airport diagram
// ---------------------------------------------------------------------------
async function loadAirportDiagram(airport, reports) {
  currentAirport = airport;
  document.getElementById('map-breadcrumb').style.display = 'flex';
  document.getElementById('map-airport-name').textContent = `${airport.name || airport.code} (${airport.code})`;

  if (geoMap) { geoMap.remove(); geoMap = null; }

  const lat = airport.lat;
  const lon = airport.lon;

  airportMap = L.map('main-map', {
    center: [lat, lon],
    zoom: 15,
    zoomControl: true,
  });

  // OSM base with aerodrome/aeroway features visible at this zoom
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(airportMap);

  // Plot incident markers
  reports.forEach(r => {
    const zone = r.airport_zone || 'unknown';
    const { color, symbol } = ZONE_ICONS[zone] || ZONE_ICONS.unknown;
    const cat = categoryFromReport(r);
    const catColor = CATEGORY_COLORS[cat] || color;

    // Offset markers slightly so they don't all stack on the airport centroid.
    // In a full implementation this would use parsed runway/taxiway geometry.
    const jitter = () => (Math.random() - 0.5) * 0.006;
    const markerLat = lat + jitter();
    const markerLon = lon + jitter();

    const icon = L.divIcon({
      className: '',
      html: `<div style="
        background:${catColor};
        color:#0a0c10;
        width:22px;height:22px;
        border-radius:50%;
        display:flex;align-items:center;justify-content:center;
        font-size:11px;font-weight:700;
        border:2px solid rgba(255,255,255,0.2);
        box-shadow:0 2px 6px rgba(0,0,0,0.5);
      ">${symbol}</div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });

    const marker = L.marker([markerLat, markerLon], { icon }).addTo(airportMap);
    marker.bindPopup(buildPopup(r));
  });

  updateMapLegend(reports);
}

function buildPopup(r) {
  const conf = r.location_confidence || 'anonymous';
  return `
    <div style="font-family:monospace;font-size:12px;max-width:280px;">
      <strong style="color:#e8c46a">ACN ${r.ACN || '—'}</strong>
      <span style="float:right;font-size:10px;color:#6b7a99">${formatDate(r.Date)}</span><br>
      <span style="font-size:10px;color:#6b7a99">${r['Flight Phase'] || '—'} · ${r.airport_zone || '—'}</span><br><br>
      <div style="font-size:11px;line-height:1.5">${(r.Synopsis || r.Narrative || '').slice(0, 200)}…</div><br>
      <span style="font-size:9px;color:#6b7a99">Location: ${conf}</span>
    </div>
  `;
}

function formatDate(d) {
  if (!d) return '—';
  const y = d.slice(0, 4), m = d.slice(4, 6);
  const months = ['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[parseInt(m)]} ${y}`;
}

function backToGeoMap() {
  document.getElementById('map-breadcrumb').style.display = 'none';
  if (airportMap) { airportMap.remove(); airportMap = null; }
  window._initMapView();
}

function updateMapLegend(reports) {
  const cats = {};
  reports.forEach(r => {
    const c = categoryFromReport(r);
    cats[c] = (cats[c] || 0) + 1;
  });
  const legend = document.getElementById('map-legend-items');
  if (!legend) return;
  legend.innerHTML = Object.entries(cats)
    .sort((a, b) => b[1] - a[1])
    .map(([cat, count]) => `
      <div class="legend-item">
        <span class="legend-dot" style="background:${CATEGORY_COLORS[cat] || '#6b7a99'}"></span>
        ${cat} <span style="color:var(--text-dim);margin-left:4px">(${count})</span>
      </div>
    `).join('');
}

window.backToGeoMap = backToGeoMap;
window._initMapView = async function () {
  const airportCode = document.getElementById('airportSelect')?.value;
  if (!airportCode) return;

  // Load airport metadata
  const res = await fetch('/api/airports');
  const data = await res.json();
  const airports = (data.airports || []).filter(a => a.lat && a.lon);
  await initGeoMap(airports);
};
