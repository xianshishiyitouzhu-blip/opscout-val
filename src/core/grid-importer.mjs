import { MAPS } from './maps.mjs';
import { AGENT_ROLES, UTILITY_TYPES } from './datasets.mjs';

function normalizeMapName(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  for (const key of Object.keys(MAPS)) {
    if (key.toLowerCase() === clean) return key;
  }
  return 'Ascent';
}

function clampCoord(v, fallback = 500) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  // Support normalized 0..1 coordinates as well as 0..1000 map coordinates
  const scaled = n >= 0 && n <= 1 ? Math.round(n * 1000) : Math.round(n);
  return Math.max(20, Math.min(980, scaled));
}

function finiteNumber(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Parses and normalizes a GRID Esports `seriesState` JSON payload (or OpScout flat JSON)
 * into OpScout's internal series schema with explicit `provenance: "grid_imported"`.
 */
export function importGridSeriesJson(rawInput) {
  const data = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
  if (!data || typeof data !== 'object') {
    throw new Error('GRID payload must be a JSON object');
  }

  const root = data.data?.seriesState || data.seriesState || data;
  const games = Array.isArray(root.games) ? root.games : null;
  if (!games || games.length === 0) {
    throw new Error('Expected `seriesState.games` array with at least one VALORANT map');
  }

  const game = games[0];
  const mapName = normalizeMapName(game.map?.name || game.mapName);
  const rawTeams = Array.isArray(game.teams) && game.teams.length >= 2 ? game.teams : null;
  if (!rawTeams) {
    throw new Error('Expected at least 2 teams inside `games[0].teams`');
  }

  const teams = rawTeams.slice(0, 2).map((t, idx) => {
    const tag = String(t.code || t.tag || t.name || `T${idx + 1}`)
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 5) || `T${idx + 1}`;
    const roster = (Array.isArray(t.players) ? t.players : []).map((p) => {
      const agent = String(p.character?.name || p.agent || 'Jett');
      return {
        name: String(p.name || 'Player').slice(0, 32),
        agent,
        role: AGENT_ROLES[agent] || 'Flex',
        utilTypes: ['smoke', 'flash'],
      };
    });
    return {
      tag,
      name: String(t.name || tag).slice(0, 48),
      roster,
    };
  });

  const segments = Array.isArray(game.segments) ? game.segments : Array.isArray(game.rounds) ? game.rounds : [];
  if (segments.length === 0) {
    throw new Error('Expected at least one round inside `games[0].segments` (or `rounds`)');
  }

  let scoreA = 0;
  let scoreB = 0;
  const rounds = segments.map((seg, idx) => {
    const rNum = Math.max(1, Math.round(finiteNumber(seg.sequenceNumber ?? seg.round, idx + 1)));
    const sideA =
      seg.sideA === 'ATK' ? 'ATK' : seg.sideA === 'DEF' ? 'DEF' : rNum <= 12 ? 'DEF' : 'ATK';
    const sideB = sideA === 'DEF' ? 'ATK' : 'DEF';
    const winner = String(seg.winnerCode || seg.winner || teams[0].tag).toUpperCase();
    if (winner === teams[0].tag) scoreA += 1;
    else scoreB += 1;

    const rawOps = Array.isArray(seg.operatorEvents) ? seg.operatorEvents : [];
    const opEvents = rawOps.map((ev) => {
      const tSec = Math.max(0, Math.min(120, finiteNumber(ev.timeSec, 20)));
      const x = clampCoord(ev.x, 500);
      const y = clampCoord(ev.y, 400);
      return {
        round: rNum,
        team: String(ev.team || teams[0].tag).toUpperCase(),
        player: String(ev.player || 'Unknown').slice(0, 32),
        agent: String(ev.agent || 'Jett'),
        side: ev.side === 'ATK' ? 'ATK' : 'DEF',
        zone: String(ev.zone || 'Mid').slice(0, 40),
        x,
        y,
        aimX: ev.aimX !== undefined ? clampCoord(ev.aimX, x) : x,
        aimY: ev.aimY !== undefined ? clampCoord(ev.aimY, y) : clampCoord(y + 120, 520),
        timeSec: tSec,
        phase: tSec <= 25 ? 'early' : tSec <= 65 ? 'mid' : 'late',
        econBefore: Math.max(0, finiteNumber(ev.econBefore, 5200)),
        buyKind: ['full_buy', 'saved', 'glass_cannon', 'bonus'].includes(ev.buyKind) ? ev.buyKind : 'full_buy',
        firstKill: Boolean(ev.firstKill),
        firstDeath: Boolean(ev.firstDeath),
        kills: Math.max(0, Math.round(finiteNumber(ev.kills, ev.firstKill ? 1 : 0))),
        rePeeked: Boolean(ev.rePeeked),
        repositioned: !ev.rePeeked,
        survived: ev.survived !== undefined ? Boolean(ev.survived) : !ev.firstDeath,
        droppedToEnemy: Boolean(ev.droppedToEnemy),
      };
    });

    const rawUtils = Array.isArray(seg.abilities) ? seg.abilities : Array.isArray(seg.utilities) ? seg.utilities : [];
    const utilities = rawUtils.map((u) => {
      const tSec = Math.max(0, Math.min(120, finiteNumber(u.timeSec, 22)));
      const type = UTILITY_TYPES.includes(String(u.type || '').toLowerCase())
        ? String(u.type).toLowerCase()
        : 'smoke';
      return {
        round: rNum,
        team: String(u.team || teams[0].tag).toUpperCase(),
        player: String(u.player || 'Unknown').slice(0, 32),
        agent: String(u.agent || 'Omen'),
        side: u.side === 'ATK' ? 'ATK' : 'DEF',
        type,
        ability: String(u.ability || type).slice(0, 36),
        zone: String(u.zone || 'Choke').slice(0, 40),
        x: clampCoord(u.x, 500),
        y: clampCoord(u.y, 450),
        timeSec: tSec,
        phase: tSec <= 25 ? 'early' : tSec <= 65 ? 'mid' : 'late',
        assistedKill: Boolean(u.assistedKill),
        teamFlash: Boolean(u.teamFlash),
        trapTriggered: Boolean(u.trapTriggered),
        trapBroken: Boolean(u.trapBroken),
        delaySec: Math.max(0, finiteNumber(u.delaySec, 0)),
        blockedOpLine: Boolean(u.blockedOpLine),
      };
    });

    return {
      round: rNum,
      half: rNum <= 12 ? 1 : 2,
      sideA,
      sideB,
      econA: Math.max(0, finiteNumber(seg.econA, 4500)),
      econB: Math.max(0, finiteNumber(seg.econB, 4500)),
      boughtOpA: opEvents.some((e) => e.team === teams[0].tag),
      boughtOpB: opEvents.some((e) => e.team === teams[1].tag),
      winner,
      endReason: String(seg.endReason || 'elimination'),
      scoreAfter: `${scoreA}-${scoreB}`,
      opEvents,
      utilities,
    };
  });

  const seriesId = `grid-${String(root.id || Date.now()).replace(/[^A-Za-z0-9_-]/g, '')}`;
  return {
    id: seriesId,
    title: `${teams[0].name} vs ${teams[1].name} — ${mapName} (GRID Import)`,
    league: String(root.tournament?.name || 'GRID Series Import').slice(0, 64),
    map: mapName,
    date: String(root.startedAt || new Date().toISOString()).slice(0, 10),
    provenance: 'grid_imported',
    provenanceNote: `Imported from GRID-compatible JSON (id: ${root.id || 'custom'}).`,
    teams,
    finalScore: { [teams[0].tag]: scoreA, [teams[1].tag]: scoreB },
    rounds,
  };
}
