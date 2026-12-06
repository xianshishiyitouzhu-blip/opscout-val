#!/usr/bin/env node
import { BENCHMARK_SERIES, SAMPLE_GRID_PAYLOAD } from '../src/core/datasets.mjs';
import { getMap } from '../src/core/maps.mjs';
import { analyzeOperatorTendencies, estimateOperatorBuyProbability } from '../src/core/operator-engine.mjs';
import { analyzeUtilityEfficiency, scoreCustomPlacement } from '../src/core/utility-engine.mjs';
import { importGridSeriesJson } from '../src/core/grid-importer.mjs';
import { buildCoachPrepMarkdown, buildOperatorEventsCsv } from '../src/core/exporter.mjs';
import { fetchPublicValorantCatalog } from '../src/core/valorant-api.mjs';

const series = BENCHMARK_SERIES[0];
const mapDef = getMap(series.map);
const opReport = analyzeOperatorTendencies(series);
const utilReport = analyzeUtilityEfficiency(series, mapDef);

const pin = scoreCustomPlacement({ x: 785, y: 410, type: 'smoke' }, mapDef, opReport.anchors);
const pred = estimateOperatorBuyProbability({ credits: 5800, side: 'DEF', agent: 'Jett', winStreak: 2 });
const imported = importGridSeriesJson(SAMPLE_GRID_PAYLOAD);
const md = buildCoachPrepMarkdown({ series, opReport, utilReport, customPlacements: [pin] });
const csv = buildOperatorEventsCsv(series);

console.log(`\n🎯 OpScout VAL — Deterministic Scouting Brief Demo`);
console.log('─'.repeat(64));
console.log(`Series           : ${series.title} (${series.provenance})`);
console.log(`Operator Rounds  : ${opReport.totalOpRounds} | FK%: ${opReport.fkRatePct}% | Discipline: ${opReport.disciplineIndex}%`);
console.log(`Top Counter-Strat: ${opReport.counterStrats[0].side} ${opReport.counterStrats[0].zone} [${opReport.counterStrats[0].window}]`);
console.log(`Buy-Round Pred.  : ${Math.round(pred.probability * 100)}% (${pred.riskTier})`);
console.log(`Utility Tracked  : ${utilReport.total} | Flash Conv: ${utilReport.flashConversionPct}% | Chokes: ${utilReport.chokeCoveragePct}%`);
console.log(`Sample Smoke Pin : Grade ${pin.grade} (${pin.composite}/100, blocks ${pin.linesBlocked} Op sightlines)`);
console.log(`GRID Sample Imp. : ${imported.title} (${imported.rounds.length} rounds, ${imported.provenance})`);
console.log(`Export Sizes     : Markdown ${md.length} chars | CSV ${csv.split('\r\n').length - 2} rows`);

if (process.env.OFFLINE !== '1') {
  try {
    const live = await fetchPublicValorantCatalog();
    console.log(`Live Metadata    : ${live.source} -> ${live.mapCount} maps, ${live.agentCount} playable agents`);
  } catch (err) {
    console.log(`Live Metadata    : skipped (${err.message})`);
  }
}
console.log('');
