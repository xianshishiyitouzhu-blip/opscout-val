/**
 * Coach Prep Brief Exporters: Markdown (.md), JSON (.json), and RFC-4180 formula-safe CSV (.csv).
 */

const FORMULA_LEAD_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(raw) {
  let str = String(raw ?? '');
  // Neutralize spreadsheet formula injection (OWASP CSV Injection defense)
  if (FORMULA_LEAD_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildOperatorEventsCsv(series) {
  const header = [
    'series_id',
    'provenance',
    'map',
    'round',
    'team',
    'player',
    'agent',
    'side',
    'zone',
    'x',
    'y',
    'time_sec',
    'buy_kind',
    'first_kill',
    'first_death',
    'kills',
    're_peeked',
    'survived',
  ];
  const rows = [header.join(',')];
  for (const r of series.rounds || []) {
    for (const ev of r.opEvents || []) {
      rows.push(
        [
          series.id,
          series.provenance,
          series.map,
          ev.round,
          ev.team,
          ev.player,
          ev.agent,
          ev.side,
          ev.zone,
          ev.x,
          ev.y,
          ev.timeSec,
          ev.buyKind,
          ev.firstKill,
          ev.firstDeath,
          ev.kills,
          ev.rePeeked,
          ev.survived,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }
  return rows.join('\r\n') + '\r\n';
}

export function buildCoachPrepMarkdown({ series, opReport, utilReport, customPlacements = [] }) {
  const [tA, tB] = series.teams;
  const sA = series.finalScore?.[tA.tag] ?? 0;
  const sB = series.finalScore?.[tB.tag] ?? 0;

  const lines = [
    `# OpScout VAL — Coach Prep Brief: ${series.title}`,
    '',
    `- **Map:** ${series.map} | **League:** ${series.league} | **Date:** ${series.date}`,
    `- **Score:** ${tA.name} (${tA.tag}) **${sA} – ${sB}** ${tB.name} (${tB.tag}) (${series.rounds.length} rounds)`,
    `- **Data Provenance:** \`${series.provenance}\` — ${series.provenanceNote}`,
    '',
    '## 1. Operator Tendency & Sniper Summary',
    `- **Total Operator Rounds:** ${opReport.totalOpRounds} (${opReport.roundSharePct}% team-round share)`,
    `- **First-Kill Rate:** ${opReport.fkRatePct}% (${opReport.firstKills} FK / ${opReport.firstDeaths} FD) | **Kills / Op Round:** ${opReport.killsPerOpRound}`,
    `- **Survival Rate:** ${opReport.survivalPct}% | **Discipline Index (Reposition):** ${opReport.disciplineIndex}% (Re-peek: ${opReport.rePeekPct}%)`,
    '',
    '| Team | Player | Agent | Op Rds | FK:FD | K/OpRd | Surv% | Re-Peek% | Archetype | Top Anchor |',
    '|---|---|---|---:|---:|---:|---:|---:|---|---|',
    ...opReport.players.map(
      (p) =>
        `| ${p.team} | ${p.player} | ${p.agent} | ${p.opRounds} | ${p.fk}:${p.fd} (${p.fkFdRatio}) | ${p.killsPerOpRound} | ${p.survivalPct}% | ${p.rePeekPct}% | ${p.styleTag} | ${p.favoriteZone} |`
    ),
    '',
    '## 2. Priority Counter-Strat Calls (Anti-Operator)',
    ...opReport.counterStrats.map(
      (c) =>
        `${c.priority}. **${c.side} ${c.zone}** (Threat **${c.threatScore}/100**, Window \`${c.window}\`): *${c.counterUtility}*. ${c.tacticalCall}`
    ),
    '',
    '## 3. Utility Placement & Efficiency Metrics',
    `- **Tracked Abilities:** ${utilReport.total} (Smokes: ${utilReport.byType.smoke}, Flashes: ${utilReport.byType.flash}, Recon: ${utilReport.byType.recon}, Mollies: ${utilReport.byType.molly}, Traps: ${utilReport.byType.trap})`,
    `- **Flash Assist Conversion:** ${utilReport.flashConversionPct}% (Team-Flash Risk: ${utilReport.teamFlashPct}%)`,
    `- **Recon Conversion:** ${utilReport.reconConversionPct}% | **Op Sightlines Denied:** ${utilReport.opDenials}`,
    `- **Sentinel Traps:** ${utilReport.trapTriggerPct}% triggered vs ${utilReport.trapBrokenPct}% broken pre-contact`,
    `- **Delay Seconds Bought:** ${utilReport.totalDelaySec}s | **Choke Coverage:** ${utilReport.chokeCoveragePct}%`,
    `- **Round Win-Rate Delta (Impact Utility vs Dry):** ${utilReport.impactWinPct}% vs ${utilReport.dryWinPct}% (**${utilReport.winRateDeltaPct >= 0 ? '+' : ''}${utilReport.winRateDeltaPct}%**)`,
  ];

  if (customPlacements.length > 0) {
    lines.push('', '## 4. Custom Coach Utility Plan');
    for (const p of customPlacements) {
      lines.push(
        `- **${p.type.toUpperCase()}** near **${p.nearestChoke}** \`(${p.x}, ${p.y})\` — Grade **${p.grade}** (${p.composite}/100, blocks ${p.linesBlocked} Op sightlines)`
      );
    }
  }

  lines.push('', '---', '*Generated deterministically by OpScout VAL.*');
  return lines.join('\n') + '\n';
}
