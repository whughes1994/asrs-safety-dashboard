/**
 * analytics_view.js
 * Trend + category dashboard for anonymous (unlocated) reports.
 * Also used for AI analysis panel.
 */

let analyticsCharts = {};

// ---------------------------------------------------------------------------
// Entry point — called when airport changes or analytics tab activates
// ---------------------------------------------------------------------------
async function initAnalyticsView(airportCode) {
  if (!airportCode) return;

  const statsRes = await fetch(`/api/stats/${airportCode}`);
  const stats = await statsRes.json();

  renderStatCards(stats);
  await buildCharts(airportCode, stats);
  await renderRecords(airportCode);
  populateAIDropdown(airportCode);
}

// ---------------------------------------------------------------------------
// Stat cards
// ---------------------------------------------------------------------------
function renderStatCards(stats) {
  const located = stats.by_location_confidence?.known + stats.by_location_confidence?.inferred || 0;
  const anon = stats.by_location_confidence?.anonymous || 0;

  const cards = [
    { label: 'Total Reports', value: stats.total, sub: 'in dataset', accent: 'var(--accent)' },
    { label: 'Located', value: located, sub: 'known / inferred airport', accent: 'var(--accent4)' },
    { label: 'Anonymous', value: anon, sub: 'no airport identified', accent: 'var(--text-muted)' },
    { label: 'Top Phase', value: topKey(stats.by_phase), sub: 'most common flight phase', accent: 'var(--accent2)' },
    { label: 'Top Anomaly', value: topKey(stats.by_anomaly), sub: 'most frequent event type', accent: 'var(--accent3)' },
  ];

  const row = document.getElementById('statRow');
  if (!row) return;
  row.innerHTML = cards.map(c => `
    <div class="stat-card" style="--card-accent:${c.accent}">
      <div class="stat-label">${c.label}</div>
      <div class="stat-value" style="font-size:${typeof c.value === 'string' && c.value.length > 6 ? '16px' : '32px'}">${c.value ?? '—'}</div>
      <div class="stat-sub">${c.sub}</div>
    </div>
  `).join('');
}

function topKey(obj) {
  if (!obj) return '—';
  const entries = Object.entries(obj);
  if (!entries.length) return '—';
  return entries.sort((a, b) => b[1] - a[1])[0][0].split(/[/,]/)[0].trim().slice(0, 18);
}

// ---------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------
async function buildCharts(airportCode, stats) {
  destroyCharts();

  // Timeline — fetch all reports for time series
  const reportsRes = await fetch(`/api/reports/${airportCode}?limit=1000`);
  const reportsData = await reportsRes.json();
  const reports = reportsData.reports || [];

  buildTimelineChart(reports);
  buildBarChart('phaseChart', stats.by_phase, 'Flight Phase', '#5b9cf6');
  buildBarChart('problemChart', stats.by_problem, 'Primary Problem', '#e8c46a');
  buildBarChart('hfChart', stats.by_human_factor, 'Human Factor', '#b478f0');
  buildStackedTrend(reports);
}

function destroyCharts() {
  Object.values(analyticsCharts).forEach(c => c.destroy());
  analyticsCharts = {};
}

function buildTimelineChart(reports) {
  const monthly = {};
  reports.forEach(r => {
    const key = (r.Date || '000000').slice(0, 6);
    monthly[key] = (monthly[key] || 0) + 1;
  });
  const sorted = Object.entries(monthly).sort((a, b) => a[0].localeCompare(b[0]));
  const canvas = document.getElementById('timelineChart');
  if (!canvas) return;
  analyticsCharts.timeline = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: sorted.map(([k]) => fmtMonth(k)),
      datasets: [{
        data: sorted.map(([, v]) => v),
        backgroundColor: '#5b9cf6',
        borderRadius: 3,
      }],
    },
    options: {
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: '#1e2430' } },
        y: { grid: { color: '#1e2430' }, beginAtZero: true },
      },
    },
  });
}

function buildBarChart(canvasId, obj, label, color) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || !obj) return;
  const entries = Object.entries(obj).slice(0, 8);
  analyticsCharts[canvasId] = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: entries.map(([k]) => k.length > 26 ? k.slice(0, 24) + '…' : k),
      datasets: [{ data: entries.map(([, v]) => v), backgroundColor: color, borderRadius: 3, borderSkipped: false }],
    },
    options: {
      indexAxis: 'y',
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: '#1e2430' }, beginAtZero: true },
        y: { grid: { display: false } },
      },
    },
  });
}

function buildStackedTrend(reports) {
  const canvas = document.getElementById('stackedTrend');
  if (!canvas) return;
  const monthMap = {};
  reports.forEach(r => {
    const d = (r.Date || '000000').slice(0, 6);
    if (!monthMap[d]) monthMap[d] = { ground: 0, wake: 0, uas: 0, atc: 0, other: 0 };
    const a = (r.Anomaly || '').toLowerCase();
    if (a.includes('ground')) monthMap[d].ground++;
    else if (a.includes('wake')) monthMap[d].wake++;
    else if (a.includes('uas') || a.includes('airspace violation')) monthMap[d].uas++;
    else if (a.includes('atc')) monthMap[d].atc++;
    else monthMap[d].other++;
  });
  const sorted = Object.entries(monthMap).sort((a, b) => a[0].localeCompare(b[0]));
  const cats = {
    ground: { label: 'Ground Events', color: '#f07070' },
    wake:   { label: 'Wake Turbulence', color: '#e8c46a' },
    uas:    { label: 'UAS / Airspace', color: '#5b9cf6' },
    atc:    { label: 'ATC Issues', color: '#5de8b0' },
    other:  { label: 'Other', color: '#6b7a99' },
  };
  analyticsCharts.stacked = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: sorted.map(([k]) => fmtMonth(k)),
      datasets: Object.entries(cats).map(([key, c]) => ({
        label: c.label,
        data: sorted.map(([, v]) => v[key] || 0),
        backgroundColor: c.color,
        borderRadius: 2,
      })),
    },
    options: {
      plugins: { legend: { position: 'bottom', labels: { color: '#6b7a99', boxWidth: 12 } } },
      scales: {
        x: { stacked: true, grid: { color: '#1e2430' } },
        y: { stacked: true, grid: { color: '#1e2430' }, beginAtZero: true },
      },
    },
  });
}

function fmtMonth(d) {
  const months = ['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[parseInt(d.slice(4, 6))]} ${d.slice(0, 4)}`;
}

// ---------------------------------------------------------------------------
// Records panel
// ---------------------------------------------------------------------------
let allRecords = [];

async function renderRecords(airportCode) {
  const phase   = document.getElementById('filterPhase')?.value || '';
  const problem = document.getElementById('filterProblem')?.value || '';
  const hf      = document.getElementById('filterHF')?.value || '';
  const q       = document.getElementById('searchBox')?.value || '';
  const conf    = document.getElementById('filterConf')?.value || '';

  const params = new URLSearchParams({ limit: 300 });
  if (phase)   params.set('phase', phase);
  if (problem) params.set('problem', problem);
  if (q)       params.set('q', q);
  if (conf)    params.set('confidence', conf);

  const res = await fetch(`/api/reports/${airportCode}?${params}`);
  const data = await res.json();
  allRecords = data.reports || [];

  const countEl = document.getElementById('recordsCount');
  if (countEl) countEl.textContent = `${data.total} reports · showing ${allRecords.length}`;

  const list = document.getElementById('recordsList');
  if (!list) return;
  list.innerHTML = allRecords.map(r => `
    <div class="record-card">
      <div class="record-header">
        <span class="record-acn">ACN ${r.ACN || '—'}</span>
        <span class="record-meta">${fmtMonth(r.Date || '')} · ${r['Flight Phase'] || '—'}</span>
      </div>
      <div class="record-synopsis">${(r.Synopsis || r.Narrative || '').slice(0, 220)}${(r.Synopsis || r.Narrative || '').length > 220 ? '…' : ''}</div>
      <div class="record-tags">
        ${r.Anomaly ? `<span class="tag">${r.Anomaly.slice(0, 30)}</span>` : ''}
        ${r['Primary Problem'] ? `<span class="tag">${r['Primary Problem'].slice(0, 30)}</span>` : ''}
        <span class="confidence-badge conf-${r.location_confidence || 'anonymous'}">${r.location_confidence || 'anonymous'}</span>
      </div>
    </div>
  `).join('');
}

// ---------------------------------------------------------------------------
// AI Analysis
// ---------------------------------------------------------------------------
function populateAIDropdown(airportCode) {
  const sel = document.getElementById('deepDiveACN');
  if (!sel || !allRecords.length) return;
  sel.innerHTML = allRecords.slice(0, 100).map(r =>
    `<option value="${r.ACN}">${r.ACN} — ${(r.Synopsis || '').slice(0, 60)}</option>`
  ).join('');
}

async function runAI(airportCode) {
  const prompt = document.getElementById('aiPrompt')?.value.trim();
  if (!prompt) return;
  await callAI(airportCode, prompt, 'aiOutput', 'aiSpinner', 'aiRunBtn');
}

async function runBrief(airportCode) {
  const res = await fetch(`/api/ai/${airportCode}/brief`, { method: 'POST' });
  const data = await res.json();
  const el = document.getElementById('briefOutput');
  if (el) { el.textContent = data.result; el.classList.add('visible'); }
}

async function runDeepDive(airportCode) {
  const acn = document.getElementById('deepDiveACN')?.value;
  if (!acn) return;
  const prompt = `Provide a detailed safety analysis for report ACN ${acn}. What happened, what were the contributing factors, and what can be done to prevent recurrence?`;
  await callAI(airportCode, prompt, 'deepDiveOutput', 'deepDiveSpinner', null);
}

async function callAI(airportCode, prompt, outputId, spinnerId, btnId) {
  const outputEl = document.getElementById(outputId);
  const spinnerEl = document.getElementById(spinnerId);
  if (btnId) document.getElementById(btnId).disabled = true;
  outputEl?.classList.remove('visible');
  if (spinnerEl) { spinnerEl.classList.add('visible'); spinnerEl.textContent = '◈ Analyzing…'; }

  try {
    const res = await fetch(`/api/ai/${airportCode}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    });
    const data = await res.json();
    if (outputEl) { outputEl.textContent = data.result || 'No response.'; outputEl.classList.add('visible'); }
  } catch (e) {
    if (outputEl) { outputEl.textContent = `Error: ${e.message}`; outputEl.classList.add('visible'); }
  } finally {
    if (spinnerEl) spinnerEl.classList.remove('visible');
    if (btnId) document.getElementById(btnId).disabled = false;
  }
}

window.initAnalyticsView = initAnalyticsView;
window.renderRecords = renderRecords;
window.runAI = runAI;
window.runBrief = runBrief;
window.runDeepDive = runDeepDive;
