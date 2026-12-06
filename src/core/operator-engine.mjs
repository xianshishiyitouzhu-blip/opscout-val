/**
 * Blueprint A: Operator Tendency & Sniper Profiler Engine.
 * - Explainable logistic Operator Buy-Round Probability model
 * - Spatial anchor clustering (zone aggregation + mean sightline vector)
 * - Timing splits (Early <=25s, Mid 26-65s, Late >65s)
 * - Re-peek vs Reposition discipline index
 * - Automated counter-strat recommendations mapped to top enemy Op lines
 */

export const OPERATOR_COST = 4700;

const AGENT_OP_AFFINITY = {
  Jett: 1.15,
  Chamber: 1.25,
  Yoru: 0.55,
  Omen: 0.35,
  Neon: 0.25,
  Raze: -0.35,
  Reyna: 0.45,
};

function sigmoid(z) {
  return 1 / (1 + Math.exp(-z));
}

/**
 * Predicts the probability [0..1] that an opponent's primary sniper holds an Operator this round,
 * along with explicit explainable contribution factors for coaching overlays.
 */
export function estimateOperatorBuyProbability({
  credits = 5500,
  side = 'DEF',
  agent = 'Jett',
  winStreak = 1,
  survivedWithOp = false,
  ultReady = false,
  teamEconSurplus = 1500,
}) {
  if (survivedWithOp) {
    return {
      probability: 0.99,
      riskTier: 'CONFIRMED',
      factors: [{ label: 'Carried Op from prior round', delta: '+99%' }],
    };
  }
  const c = Number(credits);
  if (!Number.isFinite(c) || c < OPERATOR_COST) {
    const dropChance = c >= 2900 && Number(teamEconSurplus) >= 4700 ? 0.16 : 0.01;
    return {
      probability: dropChance,
      riskTier: dropChance > 0.1 ? 'DROP_WATCH' : 'IMPOSSIBLE',
      factors: [
        { label: `Below 4,700 cred threshold (${c})`, delta: 'cannot self-buy' },
        ...(dropChance > 0.1 ? [{ label: 'Teammate drop surplus available', delta: '+15%' }] : []),
      ],
    };
  }

  let logit = -0.7;
  const factors = [];

  const excess = Math.min(4300, c - OPERATOR_COST);
  const econBoost = (excess / 1000) * 0.58;
  logit += econBoost;
  factors.push({ label: `Credits above 4,700 (+${excess})`, delta: `+${econBoost.toFixed(2)} logit` });

  const sideBoost = side === 'DEF' ? 0.95 : -0.65;
  logit += sideBoost;
  factors.push({ label: `${side} side sniper value`, delta: `${sideBoost >= 0 ? '+' : ''}${sideBoost.toFixed(2)} logit` });

  const agBoost = AGENT_OP_AFFINITY[agent] ?? 0.0;
  logit += agBoost;
  factors.push({ label: `Agent affinity (${agent})`, delta: `${agBoost >= 0 ? '+' : ''}${agBoost.toFixed(2)} logit` });

  const rawStreak = Number(winStreak);
  const safeStreak = Number.isFinite(rawStreak) ? rawStreak : 0;
  const streakBoost = Math.min(4, Math.max(0, safeStreak)) * 0.24;
  logit += streakBoost;
  if (streakBoost > 0) {
    factors.push({ label: `Win streak (${safeStreak})`, delta: `+${streakBoost.toFixed(2)} logit` });
  }

  if (ultReady && (agent === 'Chamber' || agent === 'Jett')) {
    const ultDelta = agent === 'Chamber' ? -0.45 : 0.35;
    logit += ultDelta;
    factors.push({
      label: agent === 'Chamber' ? 'Tour de Force ready (free Op)' : 'Blade Storm backup ready',
      delta: `${ultDelta >= 0 ? '+' : ''}${ultDelta.toFixed(2)} logit`,
    });
  }

  const rawSurplus = Number(teamEconSurplus);
  const safeSurplus = Number.isFinite(rawSurplus) ? rawSurplus : 0;
  const surplusBoost = (Math.min(5000, Math.max(-2000, safeSurplus)) / 5000) * 0.45;
  logit += surplusBoost;
  factors.push({ label: 'Team economy balance', delta: `${surplusBoost >= 0 ? '+' : ''}${surplusBoost.toFixed(2)} logit` });

  const probability = Number(Math.max(0.02, Math.min(0.97, sigmoid(logit))).toFixed(3));
  const riskTier =
    probability >= 0.72 ? 'HIGH' : probability >= 0.42 ? 'MEDIUM' : 'LOW';

  return { probability, riskTier, factors };
}

export function analyzeOperatorTendencies(series, { teamFilter = 'ALL', sideFilter = 'ALL' } = {}) {
  const allEvents = [];
  for (const r of series.rounds || []) {
    for (const ev of r.opEvents || []) {
      if (teamFilter !== 'ALL' && ev.team !== teamFilter) continue;
      if (sideFilter !== 'ALL' && ev.side !== sideFilter) continue;
      allEvents.push(ev);
    }
  }

  const totalOpRounds = allEvents.length;
  const fk = allEvents.filter((e) => e.firstKill).length;
  const fd = allEvents.filter((e) => e.firstDeath).length;
  const survived = allEvents.filter((e) => e.survived).length;
  const rePeeked = allEvents.filter((e) => e.rePeeked).length;
  const totalKills = allEvents.reduce((acc, e) => acc + (Number(e.kills) || 0), 0);
  const dropped = allEvents.filter((e) => e.droppedToEnemy).length;

  const buyBreakdown = { full_buy: 0, saved: 0, glass_cannon: 0, bonus: 0 };
  const phaseSplit = { early: { count: 0, fk: 0, fd: 0 }, mid: { count: 0, fk: 0, fd: 0 }, late: { count: 0, fk: 0, fd: 0 } };
  const zoneMap = new Map();
  const playerMap = new Map();

  for (const ev of allEvents) {
    const bk = buyBreakdown[ev.buyKind] !== undefined ? ev.buyKind : 'full_buy';
    buyBreakdown[bk] += 1;

    const ph = phaseSplit[ev.phase] ? ev.phase : 'mid';
    phaseSplit[ph].count += 1;
    if (ev.firstKill) phaseSplit[ph].fk += 1;
    if (ev.firstDeath) phaseSplit[ph].fd += 1;

    const zKey = `${ev.side}::${ev.zone}`;
    if (!zoneMap.has(zKey)) {
      zoneMap.set(zKey, {
        zone: ev.zone,
        side: ev.side,
        count: 0,
        fk: 0,
        fd: 0,
        kills: 0,
        rePeek: 0,
        sumX: 0,
        sumY: 0,
        sumAimX: 0,
        sumAimY: 0,
        sumTime: 0,
        teams: new Set(),
      });
    }
    const z = zoneMap.get(zKey);
    z.count += 1;
    if (ev.firstKill) z.fk += 1;
    if (ev.firstDeath) z.fd += 1;
    z.kills += Number(ev.kills) || 0;
    if (ev.rePeeked) z.rePeek += 1;
    z.sumX += ev.x;
    z.sumY += ev.y;
    z.sumAimX += ev.aimX ?? ev.x;
    z.sumAimY += ev.aimY ?? ev.y;
    z.sumTime += Number(ev.timeSec) || 20;
    z.teams.add(ev.team);

    const pKey = `${ev.team}::${ev.player}`;
    if (!playerMap.has(pKey)) {
      playerMap.set(pKey, {
        team: ev.team,
        player: ev.player,
        agent: ev.agent,
        opRounds: 0,
        fk: 0,
        fd: 0,
        kills: 0,
        survived: 0,
        rePeek: 0,
        glassCannon: 0,
        topZones: new Map(),
      });
    }
    const p = playerMap.get(pKey);
    p.opRounds += 1;
    if (ev.firstKill) p.fk += 1;
    if (ev.firstDeath) p.fd += 1;
    p.kills += Number(ev.kills) || 0;
    if (ev.survived) p.survived += 1;
    if (ev.rePeeked) p.rePeek += 1;
    if (ev.buyKind === 'glass_cannon') p.glassCannon += 1;
    p.topZones.set(ev.zone, (p.topZones.get(ev.zone) || 0) + 1);
  }

  const anchors = [...zoneMap.values()]
    .map((z) => ({
      zone: z.zone,
      side: z.side,
      count: z.count,
      sharePct: totalOpRounds > 0 ? Number(((z.count / totalOpRounds) * 100).toFixed(1)) : 0,
      fk: z.fk,
      fd: z.fd,
      fkRatePct: z.count > 0 ? Number(((z.fk / z.count) * 100).toFixed(1)) : 0,
      avgTimeSec: Math.round(z.sumTime / z.count),
      rePeekPct: Math.round((z.rePeek / z.count) * 100),
      x: Math.round(z.sumX / z.count),
      y: Math.round(z.sumY / z.count),
      aimX: Math.round(z.sumAimX / z.count),
      aimY: Math.round(z.sumAimY / z.count),
      teams: [...z.teams],
    }))
    .sort((a, b) => b.count - a.count || b.fkRatePct - a.fkRatePct);

  const players = [...playerMap.values()]
    .map((p) => {
      const fav = [...p.topZones.entries()].sort((a, b) => b[1] - a[1])[0];
      const disciplineScore = p.opRounds > 0 ? Math.round(((p.opRounds - p.rePeek) / p.opRounds) * 100) : 50;
      return {
        team: p.team,
        player: p.player,
        agent: p.agent,
        opRounds: p.opRounds,
        fk: p.fk,
        fd: p.fd,
        fkFdRatio: p.fd > 0 ? Number((p.fk / p.fd).toFixed(2)) : p.fk,
        killsPerOpRound: p.opRounds > 0 ? Number((p.kills / p.opRounds).toFixed(2)) : 0,
        survivalPct: p.opRounds > 0 ? Math.round((p.survived / p.opRounds) * 100) : 0,
        rePeekPct: p.opRounds > 0 ? Math.round((p.rePeek / p.opRounds) * 100) : 0,
        disciplineScore,
        styleTag: disciplineScore >= 60 ? 'One-and-Done Repositioner' : 'Greedy Re-Peeker (Punishable)',
        glassCannonCount: p.glassCannon,
        favoriteZone: fav ? `${fav[0]} (${fav[1]}×)` : '—',
      };
    })
    .sort((a, b) => b.opRounds - a.opRounds);

  const counterStrats = anchors.slice(0, 3).map((a, idx) => {
    const windowStart = Math.max(2, a.avgTimeSec - 5);
    const windowEnd = a.avgTimeSec + 4;
    const isGreedy = a.rePeekPct >= 50;
    const primaryTool =
      a.avgTimeSec <= 22
        ? 'Jump-spot + Recon Drone / Early Smoke off angle'
        : 'Pop-flash + Stun / Paranoia pair-clear';
    return {
      priority: idx + 1,
      zone: a.zone,
      side: a.side,
      threatScore: Math.min(99, Math.round(a.sharePct * 0.9 + a.fkRatePct * 0.7)),
      window: `${windowStart}s–${windowEnd}s`,
      counterUtility: primaryTool,
      tacticalCall: isGreedy
        ? `High re-peek rate (${a.rePeekPct}%). Bait first shot with jump-peek or utility, then immediately double-swing with flash to punish the re-peek.`
        : `Disciplined one-and-done anchor (${100 - a.rePeekPct}% reposition). Flush off ${a.zone} at ${windowStart}s with smoke + drone, then explode opposite lane before rotation completes.`,
    };
  });

  const teamTags = (series.teams || []).map((t) => t.tag);
  let eligibleTeamRounds = 0;
  for (const r of series.rounds || []) {
    const pairs = [
      { tag: teamTags[0], side: r.sideA || 'DEF' },
      { tag: teamTags[1], side: r.sideB || 'ATK' },
    ];
    for (const pair of pairs) {
      if (!pair.tag) continue;
      if (teamFilter !== 'ALL' && pair.tag !== teamFilter) continue;
      if (sideFilter !== 'ALL' && pair.side !== sideFilter) continue;
      eligibleTeamRounds += 1;
    }
  }
  const fallbackDenom = (series.rounds?.length || 0) * (teamFilter === 'ALL' ? 2 : 1);
  const denom = eligibleTeamRounds > 0 ? eligibleTeamRounds : fallbackDenom;

  return {
    totalOpRounds,
    roundSharePct: denom > 0 ? Number(Math.min(100, (totalOpRounds / denom) * 100).toFixed(1)) : 0,
    firstKills: fk,
    firstDeaths: fd,
    fkRatePct: totalOpRounds > 0 ? Number(((fk / totalOpRounds) * 100).toFixed(1)) : 0,
    killsPerOpRound: totalOpRounds > 0 ? Number((totalKills / totalOpRounds).toFixed(2)) : 0,
    survivalPct: totalOpRounds > 0 ? Math.round((survived / totalOpRounds) * 100) : 0,
    rePeekPct: totalOpRounds > 0 ? Math.round((rePeeked / totalOpRounds) * 100) : 0,
    disciplineIndex: totalOpRounds > 0 ? Math.round(((totalOpRounds - rePeeked) / totalOpRounds) * 100) : 0,
    droppedToEnemy: dropped,
    buyBreakdown,
    phaseSplit,
    anchors,
    players,
    counterStrats,
    events: allEvents,
  };
}
