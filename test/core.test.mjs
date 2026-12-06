import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, getMap, listMapNames } from '../src/core/maps.mjs';
import { BENCHMARK_SERIES, SAMPLE_GRID_PAYLOAD } from '../src/core/datasets.mjs';
import { estimateOperatorBuyProbability, analyzeOperatorTendencies, OPERATOR_COST } from '../src/core/operator-engine.mjs';
import { computeKdeGrid, analyzeUtilityEfficiency, scoreCustomPlacement, pointToSegmentDist } from '../src/core/utility-engine.mjs';
import { importGridSeriesJson } from '../src/core/grid-importer.mjs';
import { escapeCsvCell, buildOperatorEventsCsv, buildCoachPrepMarkdown } from '../src/core/exporter.mjs';

describe('Tactical Vector Maps & Benchmark Datasets', () => {
  it('provides 6 competitive maps with bounded normalized coordinates and chokes', () => {
    const names = listMapNames();
    assert.equal(names.length, 6);
    for (const n of names) {
      const m = MAPS[n];
      assert.ok(m.zones.length >= 10, `${n} zones`);
      assert.ok(m.chokes.length >= 4, `${n} chokes`);
      for (const ch of m.chokes) {
        assert.ok(ch.x >= 0 && ch.x <= 1000 && ch.y >= 0 && ch.y <= 1000);
        assert.ok(ch.opExposure > 0 && ch.opExposure <= 1);
      }
    }
    assert.equal(getMap('Unknown').name, 'Ascent');
  });

  it('labels every built-in series with explicit synthetic_benchmark provenance', () => {
    assert.equal(BENCHMARK_SERIES.length, 4);
    for (const s of BENCHMARK_SERIES) {
      assert.equal(s.provenance, 'synthetic_benchmark');
      assert.equal(s.rounds.length, 22);
      assert.equal(s.teams.length, 2);
    }
  });
});

describe('Blueprint A — Operator Buy Probability & Tendency Profiler', () => {
  it('respects 4,700 cred threshold, saved Op confirmation, and monotonicity', () => {
    const saved = estimateOperatorBuyProbability({ credits: 1000, survivedWithOp: true });
    assert.equal(saved.probability, 0.99);
    assert.equal(saved.riskTier, 'CONFIRMED');

    const broke = estimateOperatorBuyProbability({ credits: OPERATOR_COST - 100, teamEconSurplus: 0 });
    assert.ok(broke.probability <= 0.05);
    assert.equal(broke.riskTier, 'IMPOSSIBLE');

    const dropWatch = estimateOperatorBuyProbability({ credits: 3200, teamEconSurplus: 5000 });
    assert.equal(dropWatch.riskTier, 'DROP_WATCH');

    const lowBuy = estimateOperatorBuyProbability({ credits: 4800, side: 'DEF', agent: 'Jett', winStreak: 0 });
    const highBuy = estimateOperatorBuyProbability({ credits: 8200, side: 'DEF', agent: 'Jett', winStreak: 3 });
    assert.ok(highBuy.probability > lowBuy.probability);

    const atkBuy = estimateOperatorBuyProbability({ credits: 5800, side: 'ATK', agent: 'Jett' });
    const defBuy = estimateOperatorBuyProbability({ credits: 5800, side: 'DEF', agent: 'Jett' });
    assert.ok(defBuy.probability > atkBuy.probability);
  });

  it('aggregates spatial anchors, sniper discipline, and top 3 counter-strats cleanly', () => {
    const s = BENCHMARK_SERIES[0];
    const report = analyzeOperatorTendencies(s);
    assert.ok(report.totalOpRounds > 5);
    assert.ok(report.anchors.length >= 3);
    assert.equal(report.counterStrats.length, 3);
    assert.equal(report.players.length, 2);
    assert.equal(report.rePeekPct + report.disciplineIndex, 100);

    const defOnly = analyzeOperatorTendencies(s, { sideFilter: 'DEF' });
    assert.ok(defOnly.events.every((e) => e.side === 'DEF'));
  });
});

describe('Blueprint B — 2D Gaussian KDE Utility Engine & Placement Scorer', () => {
  it('normalizes 2D KDE intensities strictly to [0, 1]', () => {
    const grid = computeKdeGrid(
      [
        { x: 200, y: 400 },
        { x: 210, y: 405 },
        { x: 780, y: 500 },
      ],
      { gridSize: 16, bandwidth: 80 }
    );
    assert.equal(grid.cells.length, 256);
    const maxI = Math.max(...grid.cells.map((c) => c.intensity));
    const minI = Math.min(...grid.cells.map((c) => c.intensity));
    assert.equal(maxI, 1);
    assert.ok(minI >= 0);

    const empty = computeKdeGrid([]);
    assert.equal(empty.maxVal, 0);
  });

  it('computes utility conversion KPIs and scores on-choke Op-blocking smokes higher than corner drops', () => {
    const s = BENCHMARK_SERIES[0];
    const m = getMap(s.map);
    const ut = analyzeUtilityEfficiency(s, m);
    assert.ok(ut.total >= 100);
    assert.ok(ut.chokeCoveragePct >= 0 && ut.chokeCoveragePct <= 100);
    assert.ok(ut.totalDelaySec > 0);

    const op = analyzeOperatorTendencies(s);
    const goodSmoke = scoreCustomPlacement({ x: 785, y: 495, type: 'smoke' }, m, op.anchors);
    const badSmoke = scoreCustomPlacement({ x: 40, y: 940, type: 'smoke' }, m, op.anchors);
    assert.ok(goodSmoke.composite > badSmoke.composite);
    assert.equal(pointToSegmentDist(5, 5, 0, 5, 10, 5), 0);
  });
});

describe('GRID Series Importer & Formula-Safe Coach Brief Exporter', () => {
  it('imports GRID seriesState JSON with explicit grid_imported provenance and rejects invalid payloads', () => {
    const imported = importGridSeriesJson(SAMPLE_GRID_PAYLOAD);
    assert.equal(imported.provenance, 'grid_imported');
    assert.equal(imported.map, 'Ascent');
    assert.equal(imported.rounds.length, 4);
    assert.equal(imported.finalScore.CLN, 3);
    assert.equal(imported.finalScore.RVL, 1);

    // Supports normalized 0..1 coordinates
    const normCopy = structuredClone(SAMPLE_GRID_PAYLOAD);
    normCopy.seriesState.games[0].segments[0].operatorEvents[0].x = 0.5;
    normCopy.seriesState.games[0].segments[0].operatorEvents[0].y = 0.25;
    const impNorm = importGridSeriesJson(normCopy);
    assert.equal(impNorm.rounds[0].opEvents[0].x, 500);
    assert.equal(impNorm.rounds[0].opEvents[0].y, 250);

    assert.throws(() => importGridSeriesJson({}), /games/i);
    assert.throws(() => importGridSeriesJson('{bad json'), SyntaxError);
  });

  it('neutralizes CSV spreadsheet formula injection and formats complete Markdown briefs', () => {
    assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
    assert.equal(escapeCsvCell('+1+2'), "'+1+2");
    assert.equal(escapeCsvCell('-danger'), "'-danger");
    assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(escapeCsvCell('\ttab'), "'\ttab");
    assert.equal(escapeCsvCell('normal, value'), '"normal, value"');

    const s = structuredClone(BENCHMARK_SERIES[0]);
    s.rounds.find((r) => r.opEvents.length > 0).opEvents[0].player = '=HYPERLINK("x")';
    const csv = buildOperatorEventsCsv(s);
    assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));

    const m = getMap(s.map);
    const md = buildCoachPrepMarkdown({
      series: s,
      opReport: analyzeOperatorTendencies(s),
      utilReport: analyzeUtilityEfficiency(s, m),
      customPlacements: [{ type: 'smoke', nearestChoke: 'B Main Garage', x: 785, y: 500, grade: 'S', composite: 91, linesBlocked: 2 }],
    });
    assert.ok(md.includes('synthetic_benchmark'));
    assert.ok(md.includes('Custom Coach Utility Plan'));
    assert.ok(md.includes('Grade **S**'));
  });
});
