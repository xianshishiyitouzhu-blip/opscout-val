import { getMap } from '../core/maps.mjs';
import { BENCHMARK_SERIES, SAMPLE_GRID_PAYLOAD } from '../core/datasets.mjs';
import { analyzeOperatorTendencies, estimateOperatorBuyProbability } from '../core/operator-engine.mjs';
import { analyzeUtilityEfficiency, scoreCustomPlacement } from '../core/utility-engine.mjs';
import { importGridSeriesJson } from '../core/grid-importer.mjs';
import { buildCoachPrepMarkdown, buildOperatorEventsCsv } from '../core/exporter.mjs';

const $ = (id) => document.getElementById(id);

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const UTIL_COLORS = {
  smoke: '#94a3b8',
  flash: '#facc15',
  recon: '#22d3ee',
  molly: '#fb923c',
  trap: '#a78bfa',
};

const appState = {
  seriesList: [...BENCHMARK_SERIES],
  activeSeriesId: BENCHMARK_SERIES[0].id,
  team: 'ALL',
  side: 'ALL',
  utilType: 'ALL',
  phase: 'ALL',
  selectedRound: 1,
  replayTimer: null,
  customPins: [],
};

function currentSeries() {
  return appState.seriesList.find((s) => s.id === appState.activeSeriesId) || appState.seriesList[0];
}

function renderBaseMapSvg(mapDef) {
  const zoneFill = {
    site: 'rgba(255, 70, 85, 0.14)',
    mid: 'rgba(34, 211, 238, 0.08)',
    lane: 'rgba(148, 163, 184, 0.08)',
    'spawn-def': 'rgba(16, 229, 160, 0.11)',
    'spawn-atk': 'rgba(245, 158, 11, 0.11)',
  };
  const zoneStroke = {
    site: '#ff4655',
    mid: '#22d3ee',
    lane: '#314459',
    'spawn-def': '#10e5a0',
    'spawn-atk': '#f59e0b',
  };

  const gridLines = [];
  for (let i = 100; i < 1000; i += 100) {
    gridLines.push(
      `<line x1="${i}" y1="0" x2="${i}" y2="1000" stroke="#101b28" stroke-width="1" />`,
      `<line x1="0" y1="${i}" x2="1000" y2="${i}" stroke="#101b28" stroke-width="1" />`
    );
  }

  const zones = mapDef.zones
    .map(
      (z) => `
      <rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="12"
        fill="${zoneFill[z.kind] || '#0e1722'}" stroke="${zoneStroke[z.kind] || '#314459'}" stroke-width="${z.kind === 'site' ? 2.5 : 1.5}" />
      <text x="${z.x + z.w / 2}" y="${z.y + z.h / 2 + 5}" text-anchor="middle"
        fill="${z.kind === 'site' ? '#ffb3ba' : '#6c859c'}" font-size="${z.kind === 'site' ? 22 : 15}" font-weight="700">${esc(z.label)}</text>
    `
    )
    .join('');

  const callouts = (mapDef.callouts || [])
    .map(
      (c) =>
        `<text x="${c.x}" y="${c.y}" text-anchor="middle" fill="#4c647a" font-size="12" font-family="monospace">${esc(c.name)}</text>`
    )
    .join('');

  const chokes = (mapDef.chokes || [])
    .map(
      (ch) =>
        `<circle cx="${ch.x}" cy="${ch.y}" r="${ch.r}" fill="none" stroke="#2c445c" stroke-width="1.5" stroke-dasharray="6 5" />`
    )
    .join('');

  return `<rect width="1000" height="1000" fill="#060b11" />${gridLines.join('')}${zones}${chokes}${callouts}`;
}

function populateSeriesSelector() {
  const sel = $('series-select');
  sel.innerHTML = appState.seriesList
    .map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`)
    .join('');
  sel.value = appState.activeSeriesId;
}

function populateTeamFilter(series) {
  const sel = $('f-team');
  const prev = appState.team;
  sel.innerHTML =
    '<option value="ALL">All Teams</option>' +
    series.teams.map((t) => `<option value="${esc(t.tag)}">${esc(t.name)} (${esc(t.tag)})</option>`).join('');
  if (prev === 'ALL' || series.teams.some((t) => t.tag === prev)) {
    sel.value = prev;
  } else {
    appState.team = 'ALL';
    sel.value = 'ALL';
  }
}

function renderAll() {
  const series = currentSeries();
  const mapDef = getMap(series.map);
  populateTeamFilter(series);

  const prov = $('provenance-badge');
  prov.textContent = series.provenance;
  prov.className = `chip ${series.provenance === 'grid_imported' ? '' : 'chip-amber'}`;

  const [tA, tB] = series.teams;
  $('score-badge').textContent = `${tA.tag} ${series.finalScore[tA.tag]} – ${series.finalScore[tB.tag]} ${tB.tag} (${series.map})`;

  const opReport = analyzeOperatorTendencies(series, {
    teamFilter: appState.team,
    sideFilter: appState.side,
  });
  const utilReport = analyzeUtilityEfficiency(series, mapDef, {
    team: appState.team,
    side: appState.side,
    type: appState.utilType,
    phase: appState.phase,
  });

  // Top KPI strip
  $('kpi-op-rds').textContent = opReport.totalOpRounds;
  $('kpi-op-fk').textContent = `${opReport.fkRatePct}%`;
  $('kpi-util-delta').textContent = `${utilReport.winRateDeltaPct >= 0 ? '+' : ''}${utilReport.winRateDeltaPct}%`;
  $('kpi-choke-cov').textContent = `${utilReport.chokeCoveragePct}%`;

  renderOperatorTab(series, mapDef, opReport);
  renderUtilityTab(series, mapDef, utilReport, opReport);
  renderReplayTab(series, mapDef);
  renderCompareTab(opReport);
  renderBriefPreview(series, opReport, utilReport);
}

function renderOperatorTab(series, mapDef, opReport) {
  $('op-map-name').textContent = series.map;
  const svg = $('op-map-svg');

  // Build sightline cones + anchor nodes
  const cones = opReport.anchors
    .map((a) => {
      const dx = a.aimX - a.x;
      const dy = a.aimY - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = (-dy / len) * 26;
      const py = (dx / len) * 26;
      const color = a.fkRatePct >= 60 ? '#10e5a0' : a.fkRatePct >= 45 ? '#f59e0b' : '#ff4655';
      return `
        <polygon points="${a.x},${a.y} ${a.aimX + px},${a.aimY + py} ${a.aimX - px},${a.aimY - py}"
          fill="${color}" fill-opacity="0.14" />
        <line x1="${a.x}" y1="${a.y}" x2="${a.aimX}" y2="${a.aimY}"
          stroke="${color}" stroke-width="2.5" stroke-dasharray="7 5" opacity="0.85" />
      `;
    })
    .join('');

  const nodes = opReport.anchors
    .map((a) => {
      const r = Math.max(18, Math.min(42, 14 + a.count * 5));
      const color = a.fkRatePct >= 60 ? '#10e5a0' : a.fkRatePct >= 45 ? '#f59e0b' : '#ff4655';
      return `
        <g>
          <circle cx="${a.x}" cy="${a.y}" r="${r}" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="3" />
          <text x="${a.x}" y="${a.y + 5}" text-anchor="middle" fill="#fff" font-size="14" font-weight="800" font-family="monospace">${a.count}×</text>
          <text x="${a.x}" y="${a.y - r - 6}" text-anchor="middle" fill="#e2eff8" font-size="12" font-weight="700">${esc(a.side)} ${esc(a.zone)} (${a.fkRatePct}% FK)</text>
        </g>
      `;
    })
    .join('');

  svg.innerHTML = renderBaseMapSvg(mapDef) + cones + nodes;

  // Counter-strats
  const cs = $('counter-strats');
  cs.innerHTML = opReport.counterStrats.length
    ? opReport.counterStrats
        .map(
          (c) => `
          <div class="strat-card">
            <div class="card-head" style="margin-bottom:4px;">
              <strong>#${c.priority} · ${esc(c.side)} ${esc(c.zone)}</strong>
              <span class="chip chip-red">Threat ${c.threatScore} · ${esc(c.window)}</span>
            </div>
            <div><code>${esc(c.counterUtility)}</code></div>
            <p>${esc(c.tacticalCall)}</p>
          </div>
        `
        )
        .join('')
    : '<div class="empty">No Operator events match the current filter.</div>';

  // Players table
  const tbody = $('op-players-tbody');
  tbody.innerHTML = opReport.players.length
    ? opReport.players
        .map(
          (p) => `
          <tr>
            <td class="mono">${esc(p.team)}</td>
            <td><strong>${esc(p.player)}</strong></td>
            <td>${esc(p.agent)}</td>
            <td class="mono">${p.opRounds}</td>
            <td class="mono">${p.fk} : ${p.fd} (${p.fkFdRatio})</td>
            <td class="mono">${p.killsPerOpRound}</td>
            <td class="mono">${p.survivalPct}%</td>
            <td class="mono">${p.rePeekPct}%</td>
            <td class="mono"><span class="chip ${p.disciplineScore >= 60 ? '' : 'chip-red'}">${p.disciplineScore}%</span></td>
            <td>${esc(p.styleTag)}</td>
            <td>${esc(p.favoriteZone)}</td>
          </tr>
        `
        )
        .join('')
    : '<tr><td colspan="11" class="empty">No Operator rounds under active filter.</td></tr>';
}

function updatePredictor() {
  const credits = Number($('sim-credits').value);
  const surplus = Number($('sim-surplus').value);
  $('sim-credits-val').textContent = credits.toLocaleString();
  $('sim-surplus-val').textContent = surplus.toLocaleString();

  const res = estimateOperatorBuyProbability({
    credits,
    teamEconSurplus: surplus,
    agent: $('sim-agent').value,
    side: $('sim-side').value,
    winStreak: Number($('sim-streak').value),
    survivedWithOp: $('sim-survived').checked,
    ultReady: $('sim-ult').checked,
  });

  const pct = Math.round(res.probability * 100);
  $('pred-prob').textContent = `${pct}%`;
  $('pred-bar').style.width = `${pct}%`;
  const tier = $('pred-tier');
  tier.textContent = res.riskTier;
  tier.className = `chip ${pct >= 72 ? 'chip-red' : pct >= 42 ? 'chip-amber' : ''}`;
  $('pred-factors').innerHTML = res.factors
    .map((f) => `<span class="factor-pill">${esc(f.label)}: ${esc(f.delta)}</span>`)
    .join('');
}

function renderUtilityTab(series, mapDef, utilReport, opReport) {
  $('util-map-name').textContent = series.map;
  $('util-count-chip').textContent = `${utilReport.total} events`;
  const svg = $('util-map-svg');

  const heatCells = utilReport.kde.cells
    .filter((c) => c.intensity >= 0.08)
    .map((c) => {
      const alpha = (c.intensity * 0.62).toFixed(3);
      const color = c.intensity >= 0.7 ? '#ff4655' : c.intensity >= 0.4 ? '#f59e0b' : '#22d3ee';
      return `<rect x="${c.x}" y="${c.y}" width="${c.size + 1}" height="${c.size + 1}" fill="${color}" fill-opacity="${alpha}" />`;
    })
    .join('');

  const dots = utilReport.items
    .map((u) => {
      const col = UTIL_COLORS[u.type] || '#e2e8f0';
      return `<circle cx="${u.x}" cy="${u.y}" r="8" fill="${col}" stroke="#060a0f" stroke-width="1.5" opacity="0.88" />`;
    })
    .join('');

  const opLines = opReport.anchors
    .slice(0, 4)
    .map(
      (a) =>
        `<line x1="${a.x}" y1="${a.y}" x2="${a.aimX}" y2="${a.aimY}" stroke="#ff4655" stroke-width="2" stroke-dasharray="5 6" opacity="0.45" />`
    )
    .join('');

  const customSvg = appState.customPins
    .map((p, idx) => {
      const col = UTIL_COLORS[p.type] || '#10e5a0';
      return `
        <g>
          <circle cx="${p.x}" cy="${p.y}" r="${p.radius}" fill="${col}" fill-opacity="0.22" stroke="${col}" stroke-width="2.5" stroke-dasharray="6 4" />
          <circle cx="${p.x}" cy="${p.y}" r="14" fill="#060b11" stroke="${col}" stroke-width="3" />
          <text x="${p.x}" y="${p.y + 5}" text-anchor="middle" fill="#fff" font-size="13" font-weight="800">${idx + 1}</text>
        </g>
      `;
    })
    .join('');

  svg.innerHTML = renderBaseMapSvg(mapDef) + heatCells + opLines + dots + customSvg;

  $('util-kpis').innerHTML = [
    ['Flash Assist Conv.', `${utilReport.flashConversionPct}%`],
    ['Team-Flash Risk', `${utilReport.teamFlashPct}%`],
    ['Recon Conversion', `${utilReport.reconConversionPct}%`],
    ['Op Lines Denied', `${utilReport.opDenials}`],
    ['Trap Trigger / Break', `${utilReport.trapTriggerPct}% / ${utilReport.trapBrokenPct}%`],
    ['Delay Bought', `${utilReport.totalDelaySec}s`],
    ['Impact Utility WR', `${utilReport.impactWinPct}%`],
    ['Dry Round WR', `${utilReport.dryWinPct}%`],
  ]
    .map(([lbl, val]) => `<div class="kpi-box"><span>${esc(lbl)}</span><strong>${esc(val)}</strong></div>`)
    .join('');

  $('choke-list').innerHTML = utilReport.chokeStats
    .map(
      (c) => `
      <div class="choke-row">
        <div class="card-head" style="margin-bottom:0;">
          <strong>${esc(c.name)}</strong>
          <span class="chip ${c.covered ? '' : 'chip-amber'}">${c.hits} hits (${c.sharePct}%)</span>
        </div>
        <div class="mini-bar"><div class="mini-bar-fill" style="width:${Math.min(100, c.sharePct * 2.5)}%"></div></div>
      </div>
    `
    )
    .join('');

  $('pin-count').textContent = `${appState.customPins.length} pins`;
  const pinsBox = $('custom-pins-list');
  pinsBox.innerHTML = appState.customPins.length
    ? appState.customPins
        .map(
          (p, i) => `
          <div class="choke-row">
            <div class="card-head" style="margin-bottom:2px;">
              <strong>#${i + 1} ${esc(p.type.toUpperCase())} → ${esc(p.nearestChoke)}</strong>
              <span class="chip ${p.grade === 'S' || p.grade === 'A' ? '' : 'chip-amber'}">Grade ${esc(p.grade)} (${p.composite}/100)</span>
            </div>
            <div class="hint">Choke Score: ${p.chokeScore} · Op Lines Blocked: ${p.linesBlocked} · Coords (${p.x}, ${p.y})</div>
          </div>
        `
        )
        .join('')
    : '<div class="empty">Click on the tactical minimap to evaluate a counter-Op smoke, flash, or trap placement.</div>';
}

function renderReplayTab(series, mapDef) {
  if (appState.selectedRound > series.rounds.length) appState.selectedRound = 1;
  const strip = $('round-strip');
  const [tA, tB] = series.teams;

  strip.innerHTML = series.rounds
    .map((r) => {
      const hasOp = r.boughtOpA || r.boughtOpB;
      const winColor = r.winner === tA.tag ? '#22d3ee' : '#ff4655';
      return `
        <button class="rd-btn ${r.round === appState.selectedRound ? 'active' : ''}" data-rd="${r.round}" style="border-top:3px solid ${winColor};">
          <span>R${r.round}</span>
          ${hasOp ? '<span class="op-dot" title="Operator active"></span>' : '<span style="height:6px;"></span>'}
        </button>
      `;
    })
    .join('');

  strip.querySelectorAll('.rd-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.selectedRound = Number(btn.dataset.rd);
      renderReplayTab(series, mapDef);
    });
  });

  const rd = series.rounds.find((r) => r.round === appState.selectedRound) || series.rounds[0];
  $('replay-round-label').textContent = `Round ${rd.round} · Score ${rd.scoreAfter} (${rd.winner} win)`;

  const opSvg = (rd.opEvents || [])
    .map(
      (e) => `
      <line x1="${e.x}" y1="${e.y}" x2="${e.aimX}" y2="${e.aimY}" stroke="#ff4655" stroke-width="3" stroke-dasharray="8 5" />
      <circle cx="${e.x}" cy="${e.y}" r="20" fill="#ff4655" fill-opacity="0.3" stroke="#ff4655" stroke-width="3" />
      <text x="${e.x}" y="${e.y - 25}" text-anchor="middle" fill="#fff" font-size="14" font-weight="700">${esc(e.player)} (${esc(e.agent)} OP ${e.timeSec}s)</text>
    `
    )
    .join('');

  const uSvg = (rd.utilities || [])
    .map((u) => {
      const col = UTIL_COLORS[u.type] || '#22d3ee';
      return `
        <circle cx="${u.x}" cy="${u.y}" r="14" fill="${col}" fill-opacity="0.35" stroke="${col}" stroke-width="2" />
        <text x="${u.x}" y="${u.y + 4}" text-anchor="middle" fill="#fff" font-size="10" font-family="monospace">${u.timeSec}s</text>
      `;
    })
    .join('');

  $('replay-map-svg').innerHTML = renderBaseMapSvg(mapDef) + uSvg + opSvg;

  $('replay-summary').innerHTML = `
    <div class="card-head">
      <strong>Round ${rd.round} — Winner: ${esc(rd.winner)}</strong>
      <span class="chip">${esc(rd.endReason)}</span>
    </div>
    <div class="hint mono">${esc(tA.tag)} (${esc(rd.sideA)}): ${rd.econA.toLocaleString()} cr ${rd.boughtOpA ? '· 🎯 OP ACTIVE' : ''}</div>
    <div class="hint mono">${esc(tB.tag)} (${esc(rd.sideB)}): ${rd.econB.toLocaleString()} cr ${rd.boughtOpB ? '· 🎯 OP ACTIVE' : ''}</div>
  `;

  const timeline = [
    ...(rd.opEvents || []).map((e) => ({
      t: e.timeSec,
      kind: 'op',
      label: `[${String(e.timeSec).padStart(2, '0')}s] 🎯 OP ${e.team} ${e.player} (${e.agent}) @ ${e.zone} — ${e.buyKind}, ${e.firstKill ? 'FIRST KILL' : e.firstDeath ? 'FIRST DEATH' : `${e.kills}k`}, ${e.rePeeked ? 're-peeked' : 'repositioned'}`,
    })),
    ...(rd.utilities || []).map((u) => ({
      t: u.timeSec,
      kind: 'util',
      label: `[${String(u.timeSec).padStart(2, '0')}s] ${u.type.toUpperCase()} ${u.team} ${u.player} (${u.ability}) @ ${u.zone}${u.assistedKill ? ' ★ ASSIST' : ''}${u.blockedOpLine ? ' 🛡 OP DENIED' : ''}`,
    })),
  ].sort((a, b) => a.t - b.t);

  $('replay-events').innerHTML = timeline
    .map((ev) => `<div class="tl-item tl-${ev.kind}">${esc(ev.label)}</div>`)
    .join('');
}

function renderCompareTab(opReport) {
  // Phase split SVG
  const phases = [
    { label: 'Early (0–25s)', ...opReport.phaseSplit.early },
    { label: 'Mid (26–65s)', ...opReport.phaseSplit.mid },
    { label: 'Late (66s+)', ...opReport.phaseSplit.late },
  ];
  const maxP = Math.max(4, ...phases.map((p) => p.count));
  $('phase-svg').innerHTML =
    `<line x1="40" y1="215" x2="570" y2="215" stroke="#223144" />` +
    phases
      .map((p, i) => {
        const bx = 75 + i * 170;
        const hTot = Math.round((p.count / maxP) * 165);
        const hFk = Math.round((p.fk / maxP) * 165);
        const hFd = Math.round((p.fd / maxP) * 165);
        return `
          <rect x="${bx}" y="${215 - hTot}" width="32" height="${hTot}" rx="4" fill="#38bdf8" />
          <rect x="${bx + 36}" y="${215 - hFk}" width="32" height="${hFk}" rx="4" fill="#10e5a0" />
          <rect x="${bx + 72}" y="${215 - hFd}" width="32" height="${hFd}" rx="4" fill="#ff4655" />
          <text x="${bx + 16}" y="${208 - hTot}" text-anchor="middle" fill="#cbd5e1" font-size="11">${p.count}</text>
          <text x="${bx + 52}" y="${208 - hFk}" text-anchor="middle" fill="#10e5a0" font-size="11">${p.fk}</text>
          <text x="${bx + 88}" y="${208 - hFd}" text-anchor="middle" fill="#ff8e97" font-size="11">${p.fd}</text>
          <text x="${bx + 52}" y="238" text-anchor="middle" fill="#8ea4b8" font-size="11">${esc(p.label)}</text>
        `;
      })
      .join('') +
    `<text x="45" y="24" fill="#38bdf8" font-size="11">■ Total</text><text x="105" y="24" fill="#10e5a0" font-size="11">■ First Kill</text><text x="185" y="24" fill="#ff4655" font-size="11">■ First Death</text>`;

  // Buy archetype SVG
  const buys = [
    ['Full Buy', opReport.buyBreakdown.full_buy, '#22d3ee'],
    ['Saved Op', opReport.buyBreakdown.saved, '#10e5a0'],
    ['Glass Cannon', opReport.buyBreakdown.glass_cannon, '#f59e0b'],
    ['Bonus Rd', opReport.buyBreakdown.bonus, '#a78bfa'],
  ];
  const maxB = Math.max(4, ...buys.map((b) => b[1]));
  $('buy-svg').innerHTML =
    `<line x1="40" y1="215" x2="570" y2="215" stroke="#223144" />` +
    buys
      .map(([lbl, val, col], i) => {
        const bx = 70 + i * 125;
        const bh = Math.round((val / maxB) * 165);
        return `
          <rect x="${bx}" y="${215 - bh}" width="66" height="${bh}" rx="6" fill="${col}" />
          <text x="${bx + 33}" y="${207 - bh}" text-anchor="middle" fill="#e2eff8" font-size="12" font-family="monospace">${val}</text>
          <text x="${bx + 33}" y="238" text-anchor="middle" fill="#8ea4b8" font-size="11">${esc(lbl)}</text>
        `;
      })
      .join('');

  // Cross-series table
  $('compare-tbody').innerHTML = appState.seriesList
    .map((s) => {
      const m = getMap(s.map);
      const op = analyzeOperatorTendencies(s);
      const ut = analyzeUtilityEfficiency(s, m);
      return `
        <tr>
          <td><strong>${esc(s.title)}</strong></td>
          <td>${esc(s.map)}</td>
          <td><span class="chip ${s.provenance === 'grid_imported' ? '' : 'chip-amber'}">${esc(s.provenance)}</span></td>
          <td class="mono">${s.rounds.length}</td>
          <td class="mono">${op.totalOpRounds}</td>
          <td class="mono">${op.fkRatePct}%</td>
          <td class="mono">${op.disciplineIndex}%</td>
          <td class="mono">${ut.flashConversionPct}%</td>
          <td class="mono">${ut.winRateDeltaPct >= 0 ? '+' : ''}${ut.winRateDeltaPct}%</td>
        </tr>
      `;
    })
    .join('');
}

function renderBriefPreview(series, opReport, utilReport) {
  $('brief-preview').textContent = buildCoachPrepMarkdown({
    series,
    opReport,
    utilReport,
    customPlacements: appState.customPins,
  });
}

function triggerDownload(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Event bindings
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

$('series-select').addEventListener('change', (e) => {
  appState.activeSeriesId = e.target.value;
  appState.team = 'ALL';
  appState.selectedRound = 1;
  appState.customPins = [];
  renderAll();
});

$('f-team').addEventListener('change', (e) => { appState.team = e.target.value; renderAll(); });
$('f-side').addEventListener('change', (e) => { appState.side = e.target.value; renderAll(); });
$('f-util-type').addEventListener('change', (e) => { appState.utilType = e.target.value; renderAll(); });
$('f-phase').addEventListener('change', (e) => { appState.phase = e.target.value; renderAll(); });

for (const id of ['sim-credits', 'sim-surplus', 'sim-agent', 'sim-side', 'sim-streak', 'sim-survived', 'sim-ult']) {
  $(id).addEventListener('input', updatePredictor);
  $(id).addEventListener('change', updatePredictor);
}

// Click-to-place custom utility sandbox on SVG minimap
$('util-map-svg').addEventListener('click', (ev) => {
  const svg = $('util-map-svg');
  const rect = svg.getBoundingClientRect();
  const x = ((ev.clientX - rect.left) / rect.width) * 1000;
  const y = ((ev.clientY - rect.top) / rect.height) * 1000;
  const series = currentSeries();
  const mapDef = getMap(series.map);
  const opReport = analyzeOperatorTendencies(series, { teamFilter: appState.team, sideFilter: appState.side });
  const scored = scoreCustomPlacement({ x, y, type: $('sandbox-tool').value }, mapDef, opReport.anchors);
  appState.customPins.push(scored);
  renderAll();
});

$('btn-clear-pins').addEventListener('click', () => {
  appState.customPins = [];
  renderAll();
});

// Round replay auto-play
$('btn-replay-play').addEventListener('click', () => {
  const btn = $('btn-replay-play');
  if (appState.replayTimer) {
    clearInterval(appState.replayTimer);
    appState.replayTimer = null;
    btn.textContent = '▶ Auto-Play';
    return;
  }
  btn.textContent = '⏸ Pause';
  appState.replayTimer = setInterval(() => {
    const s = currentSeries();
    appState.selectedRound = (appState.selectedRound % s.rounds.length) + 1;
    renderReplayTab(s, getMap(s.map));
  }, 900);
});

// GRID JSON Importer
$('btn-load-sample-grid').addEventListener('click', () => {
  $('grid-json-input').value = JSON.stringify(SAMPLE_GRID_PAYLOAD, null, 2);
  $('import-status').textContent = 'Loaded sample GRID seriesState fixture.';
});

$('btn-import-grid').addEventListener('click', () => {
  try {
    const imported = importGridSeriesJson($('grid-json-input').value);
    const idx = appState.seriesList.findIndex((s) => s.id === imported.id);
    if (idx >= 0) appState.seriesList[idx] = imported;
    else appState.seriesList.unshift(imported);
    appState.activeSeriesId = imported.id;
    appState.customPins = [];
    appState.selectedRound = 1;
    populateSeriesSelector();
    renderAll();
    $('import-status').textContent = `Imported "${imported.title}" (${imported.rounds.length} rounds, provenance: grid_imported).`;
  } catch (err) {
    $('import-status').textContent = `Import error: ${err.message}`;
  }
});

// Downloads
$('btn-dl-md').addEventListener('click', () => {
  const s = currentSeries();
  const m = getMap(s.map);
  const md = buildCoachPrepMarkdown({
    series: s,
    opReport: analyzeOperatorTendencies(s, { teamFilter: appState.team, sideFilter: appState.side }),
    utilReport: analyzeUtilityEfficiency(s, m, { team: appState.team, side: appState.side, type: appState.utilType, phase: appState.phase }),
    customPlacements: appState.customPins,
  });
  triggerDownload(`${s.id}-coach-brief.md`, md, 'text/markdown;charset=utf-8');
});

$('btn-dl-csv').addEventListener('click', () => {
  const s = currentSeries();
  triggerDownload(`${s.id}-operator-events.csv`, buildOperatorEventsCsv(s), 'text/csv;charset=utf-8');
});

$('btn-dl-json').addEventListener('click', () => {
  const s = currentSeries();
  triggerDownload(`${s.id}-scouting-pack.json`, JSON.stringify({ series: s, customPins: appState.customPins }, null, 2), 'application/json;charset=utf-8');
});

populateSeriesSelector();
updatePredictor();
renderAll();
