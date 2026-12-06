/**
 * Blueprint B: Utility Placement & Ability Analysis Engine.
 * - 2D Gaussian Kernel Density Estimation (KDE) heatmap over 0..1000 map space
 * - Ability conversion KPIs (flash-assist %, team-flash risk, trap trigger vs break, delay bought)
 * - Choke coverage score & round win-rate delta (with utility impact vs dry)
 * - Interactive Coach Placement Scorer (rates custom Smoke/Flash/Recon/Molly/Trip drops)
 */

export function filterUtilities(series, { team = 'ALL', side = 'ALL', type = 'ALL', phase = 'ALL', agent = 'ALL' } = {}) {
  const out = [];
  for (const r of series.rounds || []) {
    for (const u of r.utilities || []) {
      if (team !== 'ALL' && u.team !== team) continue;
      if (side !== 'ALL' && u.side !== side) continue;
      if (type !== 'ALL' && u.type !== type) continue;
      if (phase !== 'ALL' && u.phase !== phase) continue;
      if (agent !== 'ALL' && u.agent !== agent) continue;
      out.push({ ...u, roundWinner: r.winner });
    }
  }
  return out;
}

/**
 * Generates a normalized [0..1] 2D Gaussian KDE grid for crisp SVG heatmap overlays.
 */
export function computeKdeGrid(points, { gridSize = 20, bandwidth = 85 } = {}) {
  const step = 1000 / gridSize;
  const twoSigmaSq = 2 * bandwidth * bandwidth;
  const cells = [];
  let maxVal = 0;

  for (let gy = 0; gy < gridSize; gy++) {
    const cy = (gy + 0.5) * step;
    for (let gx = 0; gx < gridSize; gx++) {
      const cx = (gx + 0.5) * step;
      let val = 0;
      for (const p of points) {
        const dx = cx - p.x;
        const dy = cy - p.y;
        val += Math.exp(-(dx * dx + dy * dy) / twoSigmaSq);
      }
      if (val > maxVal) maxVal = val;
      cells.push({ gx, gy, x: gx * step, y: gy * step, size: step, raw: val, intensity: 0 });
    }
  }

  if (maxVal > 0) {
    for (const c of cells) {
      c.intensity = Number((c.raw / maxVal).toFixed(4));
    }
  }
  return { gridSize, step, maxVal: Number(maxVal.toFixed(4)), cells };
}

export function analyzeUtilityEfficiency(series, mapDef, filters = {}) {
  const items = filterUtilities(series, filters);
  const total = items.length;

  const byType = { smoke: 0, flash: 0, recon: 0, molly: 0, trap: 0 };
  for (const u of items) {
    if (byType[u.type] !== undefined) byType[u.type] += 1;
  }

  const flashes = items.filter((u) => u.type === 'flash');
  const flashAssists = flashes.filter((u) => u.assistedKill).length;
  const teamFlashes = flashes.filter((u) => u.teamFlash).length;

  const recons = items.filter((u) => u.type === 'recon');
  const reconAssists = recons.filter((u) => u.assistedKill).length;

  const traps = items.filter((u) => u.type === 'trap');
  const trapsTriggered = traps.filter((u) => u.trapTriggered).length;
  const trapsBroken = traps.filter((u) => u.trapBroken).length;

  const totalDelaySec = Number(items.reduce((acc, u) => acc + (Number(u.delaySec) || 0), 0).toFixed(1));
  const opDenials = items.filter((u) => u.blockedOpLine).length;

  // Choke coverage: how many map chokes receive meaningful utility coverage
  const chokes = mapDef?.chokes || [];
  const chokeStats = chokes.map((ch) => {
    const hits = items.filter((u) => Math.hypot(u.x - ch.x, u.y - ch.y) <= ch.r * 1.9);
    const sharePct = total > 0 ? Number(((hits.length / total) * 100).toFixed(1)) : 0;
    return {
      id: ch.id,
      name: ch.name,
      hits: hits.length,
      sharePct,
      opExposure: ch.opExposure,
      covered: hits.length >= 2,
    };
  });
  const coveredCount = chokeStats.filter((c) => c.covered).length;
  const chokeCoveragePct = chokes.length > 0 ? Math.round((coveredCount / chokes.length) * 100) : 0;

  // Round win-rate delta when a team scores at least one high-value utility impact vs none
  const impactWins = { w: 0, n: 0 };
  const dryWins = { w: 0, n: 0 };
  const [teamA] = series.teams || [];
  for (const r of series.rounds || []) {
    for (const team of series.teams || []) {
      if (filters.team && filters.team !== 'ALL' && team.tag !== filters.team) continue;
      const teamSide = teamA && team.tag === teamA.tag ? r.sideA : r.sideB;
      if (filters.side && filters.side !== 'ALL' && teamSide && teamSide !== filters.side) continue;
      const tUtils = (r.utilities || []).filter((u) => {
        if (u.team !== team.tag) return false;
        if (filters.side && filters.side !== 'ALL' && u.side !== filters.side) return false;
        if (filters.type && filters.type !== 'ALL' && u.type !== filters.type) return false;
        if (filters.phase && filters.phase !== 'ALL' && u.phase !== filters.phase) return false;
        if (filters.agent && filters.agent !== 'ALL' && u.agent !== filters.agent) return false;
        return true;
      });
      const hadImpact = tUtils.some((u) => u.assistedKill || u.blockedOpLine || u.trapTriggered);
      const won = r.winner === team.tag;
      if (hadImpact) {
        impactWins.n += 1;
        if (won) impactWins.w += 1;
      } else {
        dryWins.n += 1;
        if (won) dryWins.w += 1;
      }
    }
  }
  const impactWinPct = impactWins.n > 0 ? Math.round((impactWins.w / impactWins.n) * 100) : 0;
  const dryWinPct = dryWins.n > 0 ? Math.round((dryWins.w / dryWins.n) * 100) : 0;

  const kde = computeKdeGrid(items, { gridSize: 20, bandwidth: 82 });

  return {
    total,
    byType,
    flashConversionPct: flashes.length > 0 ? Math.round((flashAssists / flashes.length) * 100) : 0,
    teamFlashPct: flashes.length > 0 ? Math.round((teamFlashes / flashes.length) * 100) : 0,
    reconConversionPct: recons.length > 0 ? Math.round((reconAssists / recons.length) * 100) : 0,
    trapTriggerPct: traps.length > 0 ? Math.round((trapsTriggered / traps.length) * 100) : 0,
    trapBrokenPct: traps.length > 0 ? Math.round((trapsBroken / traps.length) * 100) : 0,
    totalDelaySec,
    opDenials,
    chokeCoveragePct,
    chokeStats,
    impactWinPct,
    dryWinPct,
    winRateDeltaPct: impactWinPct - dryWinPct,
    kde,
    items,
  };
}

/**
 * Scores a custom coach utility marker placed on the interactive SVG minimap.
 */
export function scoreCustomPlacement({ x, y, type = 'smoke' }, mapDef, opAnchors = []) {
  const chokes = mapDef?.chokes || [];
  let bestChoke = null;
  let minChokeDist = Infinity;
  for (const ch of chokes) {
    const d = Math.hypot(x - ch.x, y - ch.y);
    if (d < minChokeDist) {
      minChokeDist = d;
      bestChoke = ch;
    }
  }

  const radius = type === 'smoke' ? 68 : type === 'molly' ? 58 : type === 'recon' ? 110 : 75;
  const chokeScore = bestChoke ? Math.max(0, Math.round((1 - minChokeDist / (radius * 2.4)) * 100)) : 25;

  // Check how well the placement intersects enemy Operator sightlines (point-to-segment distance!)
  let linesBlocked = 0;
  for (const a of opAnchors) {
    const dist = pointToSegmentDist(x, y, a.x, a.y, a.aimX, a.aimY);
    if (dist <= radius) linesBlocked += 1;
  }

  const opDenialScore = Math.min(100, linesBlocked * 38 + (bestChoke ? Math.round(bestChoke.opExposure * chokeScore * 0.45) : 0));
  const composite = Math.min(100, Math.round(chokeScore * 0.52 + opDenialScore * 0.48));
  const grade = composite >= 80 ? 'S' : composite >= 64 ? 'A' : composite >= 45 ? 'B' : 'C';

  return {
    x: Math.round(x),
    y: Math.round(y),
    type,
    radius,
    nearestChoke: bestChoke ? bestChoke.name : 'Open Lane',
    distanceToChoke: bestChoke ? Math.round(minChokeDist) : 0,
    chokeScore,
    linesBlocked,
    opDenialScore,
    composite,
    grade,
  };
}

export function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
