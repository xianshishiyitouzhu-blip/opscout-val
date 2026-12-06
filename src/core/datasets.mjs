/**
 * Clearly labeled `synthetic_benchmark` VCT & Game Changers series generator
 * using a deterministic LCG PRNG so analytics, replays, and unit tests are 100% reproducible.
 * Zero real-world players are impersonated; coaches can import real GRID JSON at any time.
 */

export const AGENT_ROLES = {
  Jett: 'Duelist',
  Chamber: 'Sentinel',
  Neon: 'Duelist',
  Raze: 'Duelist',
  Yoru: 'Duelist',
  Omen: 'Controller',
  Astra: 'Controller',
  Brimstone: 'Controller',
  Viper: 'Controller',
  Clove: 'Controller',
  Sova: 'Initiator',
  Fade: 'Initiator',
  KAYO: 'Initiator',
  Breach: 'Initiator',
  Skye: 'Initiator',
  Gekko: 'Initiator',
  Killjoy: 'Sentinel',
  Cypher: 'Sentinel',
  Vyse: 'Sentinel',
};

export const UTILITY_TYPES = ['smoke', 'flash', 'recon', 'molly', 'trap'];

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function buildSeries({ id, title, league, map, date, teamA, teamB, seed, anchors, utilSpots }) {
  const rand = makeRng(seed);
  const rounds = [];
  let scoreA = 0;
  let scoreB = 0;
  let streakA = 0;
  let streakB = 0;
  let prevOpSurvivedA = false;
  let prevOpSurvivedB = false;

  const totalRounds = 22;
  for (let r = 1; r <= totalRounds; r++) {
    const firstHalf = r <= 12;
    const sideA = firstHalf ? 'DEF' : 'ATK';
    const sideB = firstHalf ? 'ATK' : 'DEF';
    const isPistol = r === 1 || r === 13;
    const isBonus = r === 3 || r === 15;

    // Realistic player credits for primary sniper
    const sniperA = teamA.roster[0];
    const sniperB = teamB.roster[0];
    const econA = isPistol ? 800 : Math.round(clamp(2200 + streakA * 1150 + rand() * 3400, 1600, 9000));
    const econB = isPistol ? 800 : Math.round(clamp(2200 + streakB * 1150 + rand() * 3400, 1600, 9000));

    const boughtOpA =
      !isPistol &&
      (prevOpSurvivedA ||
        (econA >= 4700 && (sideA === 'DEF' ? rand() < 0.78 : rand() < 0.38)) ||
        (isBonus && econA >= 4700 && rand() < 0.45));
    const boughtOpB =
      !isPistol &&
      (prevOpSurvivedB ||
        (econB >= 4700 && (sideB === 'DEF' ? rand() < 0.72 : rand() < 0.34)));

    const opEvents = [];
    const emitOp = (team, player, side, econ, carried) => {
      const pool = anchors.filter((a) => a.side === side);
      const chosen = pool[Math.floor(rand() * pool.length)] || anchors[0];
      const jitterX = (rand() - 0.5) * 34;
      const jitterY = (rand() - 0.5) * 34;
      const tSec = Math.round(
        chosen.phase === 'early'
          ? 7 + rand() * 17
          : chosen.phase === 'mid'
          ? 27 + rand() * 34
          : 66 + rand() * 28
      );
      const fk = rand() < chosen.baseFkRate;
      const fd = !fk && rand() < 0.52;
      const rePeeked = rand() < (player.aggression ?? 0.42);
      const survived = !fd && rand() < (rePeeked ? 0.46 : 0.74);
      const kills = fk ? (rand() < 0.34 ? 2 : 1) : !fd && rand() < 0.3 ? 1 : 0;

      opEvents.push({
        round: r,
        team: team.tag,
        player: player.name,
        agent: player.agent,
        side,
        zone: chosen.zone,
        x: Math.round(clamp(chosen.x + jitterX, 50, 950)),
        y: Math.round(clamp(chosen.y + jitterY, 50, 950)),
        aimX: chosen.aimX,
        aimY: chosen.aimY,
        timeSec: tSec,
        phase: tSec <= 25 ? 'early' : tSec <= 65 ? 'mid' : 'late',
        econBefore: econ,
        buyKind: carried ? 'saved' : isBonus ? 'bonus' : econ < 5400 ? 'glass_cannon' : 'full_buy',
        firstKill: fk,
        firstDeath: fd,
        kills,
        rePeeked,
        repositioned: !rePeeked,
        survived,
        droppedToEnemy: !survived && rand() < 0.25,
      });
      return survived;
    };

    prevOpSurvivedA = boughtOpA ? emitOp(teamA, sniperA, sideA, econA, prevOpSurvivedA && !isPistol) : false;
    prevOpSurvivedB = boughtOpB ? emitOp(teamB, sniperB, sideB, econB, prevOpSurvivedB && !isPistol) : false;

    // Emit 5–8 utility placements per round
    const utilities = [];
    const utilCount = 5 + Math.floor(rand() * 4);
    for (let u = 0; u < utilCount; u++) {
      const spot = utilSpots[Math.floor(rand() * utilSpots.length)];
      const isTeamA = spot.side === sideA;
      const team = isTeamA ? teamA : teamB;
      const rosterMatch = team.roster.find((p) => p.utilTypes.includes(spot.type)) || team.roster[1];
      const tSec = Math.round(
        spot.phase === 'early'
          ? 3 + rand() * 20
          : spot.phase === 'mid'
          ? 26 + rand() * 36
          : 66 + rand() * 29
      );
      const assistedKill = spot.type === 'flash' ? rand() < 0.34 : spot.type === 'recon' ? rand() < 0.29 : false;
      const teamFlash = spot.type === 'flash' && rand() < 0.08;
      const trapTriggered = spot.type === 'trap' && rand() < 0.44;
      const trapBroken = spot.type === 'trap' && !trapTriggered && rand() < 0.38;
      const delaySec =
        spot.type === 'molly'
          ? Number((4.5 + rand() * 3.5).toFixed(1))
          : spot.type === 'smoke'
          ? Number((13.5 + rand() * 5.0).toFixed(1))
          : 0;

      utilities.push({
        round: r,
        team: team.tag,
        player: rosterMatch.name,
        agent: rosterMatch.agent,
        side: spot.side,
        type: spot.type,
        ability: spot.ability,
        zone: spot.zone,
        x: Math.round(clamp(spot.x + (rand() - 0.5) * 44, 40, 960)),
        y: Math.round(clamp(spot.y + (rand() - 0.5) * 44, 40, 960)),
        timeSec: tSec,
        phase: tSec <= 25 ? 'early' : tSec <= 65 ? 'mid' : 'late',
        assistedKill,
        teamFlash,
        trapTriggered,
        trapBroken,
        delaySec,
        blockedOpLine: spot.blocksOp && rand() < 0.72,
      });
    }

    const opAdvA = opEvents.some((e) => e.team === teamA.tag && e.firstKill) ? 0.22 : 0;
    const opAdvB = opEvents.some((e) => e.team === teamB.tag && e.firstKill) ? 0.22 : 0;
    const utilAdvA = utilities.filter((u) => u.team === teamA.tag && (u.assistedKill || u.blockedOpLine)).length * 0.04;
    const utilAdvB = utilities.filter((u) => u.team === teamB.tag && (u.assistedKill || u.blockedOpLine)).length * 0.04;
    const winProbA = clamp(0.5 + opAdvA - opAdvB + utilAdvA - utilAdvB, 0.18, 0.85);
    const winner = rand() < winProbA ? teamA.tag : teamB.tag;

    if (winner === teamA.tag) {
      scoreA += 1;
      streakA += 1;
      streakB = 0;
    } else {
      scoreB += 1;
      streakB += 1;
      streakA = 0;
    }

    const endReason =
      rand() < 0.54
        ? 'elimination'
        : (winner === teamA.tag ? sideA : sideB) === 'ATK'
        ? 'spike_detonated'
        : rand() < 0.72
        ? 'spike_defused'
        : 'time_expired';

    rounds.push({
      round: r,
      half: firstHalf ? 1 : 2,
      sideA,
      sideB,
      econA,
      econB,
      boughtOpA,
      boughtOpB,
      winner,
      endReason,
      scoreAfter: `${scoreA}-${scoreB}`,
      opEvents,
      utilities,
    });
  }

  return {
    id,
    title,
    league,
    map,
    date,
    provenance: 'synthetic_benchmark',
    provenanceNote: 'Deterministic synthetic pro-style benchmark fixture. Import live GRID JSON on Tab 5 for real match data.',
    teams: [teamA, teamB],
    finalScore: { [teamA.tag]: scoreA, [teamB.tag]: scoreB },
    rounds,
  };
}

export const BENCHMARK_SERIES = [
  buildSeries({
    id: 'gc-ascent-finals',
    title: 'Apex Blue GC vs Nova Valkyries — Map 1 (Ascent)',
    league: 'Game Changers Benchmark',
    map: 'Ascent',
    date: '2026-11-28',
    seed: 104729,
    teamA: {
      tag: 'APX',
      name: 'Apex Blue GC',
      roster: [
        { name: 'KiraV', agent: 'Jett', role: 'Duelist', aggression: 0.36, utilTypes: ['smoke'] },
        { name: 'MinaS', agent: 'Omen', role: 'Controller', utilTypes: ['smoke', 'flash'] },
        { name: 'TessaR', agent: 'Sova', role: 'Initiator', utilTypes: ['recon'] },
        { name: 'YukiL', agent: 'KAYO', role: 'Initiator', utilTypes: ['flash', 'recon', 'molly'] },
        { name: 'SoraK', agent: 'Killjoy', role: 'Sentinel', utilTypes: ['trap', 'molly'] },
      ],
    },
    teamB: {
      tag: 'NVK',
      name: 'Nova Valkyries',
      roster: [
        { name: 'Vexia', agent: 'Chamber', role: 'Sentinel', aggression: 0.58, utilTypes: ['trap'] },
        { name: 'LinaD', agent: 'Omen', role: 'Controller', utilTypes: ['smoke', 'flash'] },
        { name: 'ChloeM', agent: 'Sova', role: 'Initiator', utilTypes: ['recon'] },
        { name: 'RinaT', agent: 'Jett', role: 'Duelist', utilTypes: ['smoke'] },
        { name: 'ZaraB', agent: 'Cypher', role: 'Sentinel', utilTypes: ['trap', 'smoke'] },
      ],
    },
    anchors: [
      { side: 'DEF', zone: 'A Rafters', x: 300, y: 155, aimX: 195, aimY: 425, phase: 'early', baseFkRate: 0.64 },
      { side: 'DEF', zone: 'A Dice / Gen', x: 245, y: 245, aimX: 190, aimY: 440, phase: 'mid', baseFkRate: 0.57 },
      { side: 'DEF', zone: 'Mid Market', x: 615, y: 315, aimX: 485, aimY: 560, phase: 'early', baseFkRate: 0.61 },
      { side: 'DEF', zone: 'B Main Lane', x: 790, y: 295, aimX: 785, aimY: 535, phase: 'early', baseFkRate: 0.68 },
      { side: 'DEF', zone: 'A Tree Retake', x: 355, y: 295, aimX: 205, aimY: 255, phase: 'late', baseFkRate: 0.51 },
      { side: 'ATK', zone: 'Mid Top', x: 525, y: 645, aimX: 465, aimY: 385, phase: 'early', baseFkRate: 0.49 },
      { side: 'ATK', zone: 'A Lobby Angle', x: 200, y: 635, aimX: 215, aimY: 360, phase: 'mid', baseFkRate: 0.53 },
      { side: 'ATK', zone: 'B Lobby Post', x: 755, y: 615, aimX: 785, aimY: 330, phase: 'late', baseFkRate: 0.58 },
    ],
    utilSpots: [
      { side: 'DEF', type: 'smoke', ability: 'Dark Cover', zone: 'A Main Choke', x: 195, y: 400, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'smoke', ability: 'Dark Cover', zone: 'B Main Garage', x: 785, y: 505, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'recon', ability: 'Recon Bolt', zone: 'A Main', x: 185, y: 495, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'trap', ability: 'Alarmbot / Turret', zone: 'B Lane', x: 750, y: 410, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'trap', ability: 'Trapwire', zone: 'Mid Market', x: 615, y: 355, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'flash', ability: 'Paranoia', zone: 'A Main', x: 195, y: 445, phase: 'mid', blocksOp: true },
      { side: 'DEF', type: 'molly', ability: 'Nanoswarm', zone: 'B Entry', x: 780, y: 465, phase: 'mid', blocksOp: false },
      { side: 'ATK', type: 'smoke', ability: 'Dark Cover', zone: 'A Rafters', x: 300, y: 165, phase: 'mid', blocksOp: true },
      { side: 'ATK', type: 'smoke', ability: 'Dark Cover', zone: 'Mid Market', x: 618, y: 355, phase: 'early', blocksOp: true },
      { side: 'ATK', type: 'smoke', ability: 'Dark Cover', zone: 'A Tree Door', x: 350, y: 315, phase: 'mid', blocksOp: true },
      { side: 'ATK', type: 'flash', ability: 'FLASH/drive', zone: 'A Site Pop', x: 225, y: 315, phase: 'mid', blocksOp: true },
      { side: 'ATK', type: 'recon', ability: 'Owl Drone', zone: 'B Main', x: 785, y: 385, phase: 'early', blocksOp: true },
      { side: 'ATK', type: 'molly', ability: 'FRAG/ment', zone: 'A Gen Post-Plant', x: 255, y: 225, phase: 'late', blocksOp: false },
      { side: 'ATK', type: 'trap', ability: 'Alarmbot Flank', zone: 'A Lobby', x: 225, y: 710, phase: 'early', blocksOp: false },
    ],
  }),
  buildSeries({
    id: 'vct-haven-upper',
    title: 'Vanguard Nine vs Solstice Five — Map 2 (Haven)',
    league: 'VCT Americas Benchmark',
    map: 'Haven',
    date: '2026-12-01',
    seed: 223007,
    teamA: {
      tag: 'V9',
      name: 'Vanguard Nine',
      roster: [
        { name: 'Oxyra', agent: 'Jett', role: 'Duelist', aggression: 0.62, utilTypes: ['smoke'] },
        { name: 'Kael', agent: 'Omen', role: 'Controller', utilTypes: ['smoke', 'flash'] },
        { name: 'Devon', agent: 'Sova', role: 'Initiator', utilTypes: ['recon'] },
        { name: 'Hana', agent: 'Breach', role: 'Initiator', utilTypes: ['flash', 'molly'] },
        { name: 'Rico', agent: 'Cypher', role: 'Sentinel', utilTypes: ['trap', 'smoke'] },
      ],
    },
    teamB: {
      tag: 'SOL',
      name: 'Solstice Five',
      roster: [
        { name: 'Nyx', agent: 'Neon', role: 'Duelist', aggression: 0.51, utilTypes: ['flash'] },
        { name: 'Bram', agent: 'Astra', role: 'Controller', utilTypes: ['smoke', 'molly'] },
        { name: 'Taro', agent: 'Sova', role: 'Initiator', utilTypes: ['recon'] },
        { name: 'Iris', agent: 'Breach', role: 'Initiator', utilTypes: ['flash', 'molly'] },
        { name: 'Juno', agent: 'Killjoy', role: 'Sentinel', utilTypes: ['trap', 'molly'] },
      ],
    },
    anchors: [
      { side: 'DEF', zone: 'C Back Plat', x: 165, y: 225, aimX: 155, aimY: 545, phase: 'early', baseFkRate: 0.69 },
      { side: 'DEF', zone: 'A Long Site', x: 825, y: 270, aimX: 840, aimY: 560, phase: 'early', baseFkRate: 0.63 },
      { side: 'DEF', zone: 'Mid Window', x: 495, y: 470, aimX: 495, aimY: 660, phase: 'early', baseFkRate: 0.55 },
      { side: 'DEF', zone: 'Garage Doors', x: 315, y: 380, aimX: 315, aimY: 560, phase: 'mid', baseFkRate: 0.58 },
      { side: 'ATK', zone: 'C Long Lobby', x: 155, y: 665, aimX: 165, aimY: 280, phase: 'early', baseFkRate: 0.48 },
      { side: 'ATK', zone: 'A Long Cubby', x: 840, y: 635, aimX: 830, aimY: 285, phase: 'mid', baseFkRate: 0.52 },
    ],
    utilSpots: [
      { side: 'DEF', type: 'smoke', ability: 'Dark Cover', zone: 'C Long', x: 155, y: 415, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'trap', ability: 'Trapwire', zone: 'Garage', x: 315, y: 430, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'flash', ability: 'Flashpoint', zone: 'A Long', x: 840, y: 455, phase: 'early', blocksOp: true },
      { side: 'ATK', type: 'recon', ability: 'Owl Drone', zone: 'C Long', x: 155, y: 390, phase: 'early', blocksOp: true },
      { side: 'ATK', type: 'smoke', ability: 'Dark Cover', zone: 'A Tower', x: 695, y: 170, phase: 'mid', blocksOp: true },
      { side: 'ATK', type: 'smoke', ability: 'Dark Cover', zone: 'C Garage Link', x: 265, y: 310, phase: 'mid', blocksOp: true },
      { side: 'ATK', type: 'molly', ability: 'Aftershock', zone: 'C Logs', x: 225, y: 325, phase: 'late', blocksOp: false },
      { side: 'ATK', type: 'flash', ability: 'Paranoia', zone: 'A Site', x: 785, y: 310, phase: 'mid', blocksOp: true },
    ],
  }),
  buildSeries({
    id: 'emea-lotus-semi',
    title: 'Polaris EMEA vs Obsidian — Map 3 (Lotus)',
    league: 'VCT EMEA Benchmark',
    map: 'Lotus',
    date: '2026-12-03',
    seed: 551039,
    teamA: {
      tag: 'POL',
      name: 'Polaris EMEA',
      roster: [
        { name: 'Sven', agent: 'Chamber', role: 'Sentinel', aggression: 0.44, utilTypes: ['trap'] },
        { name: 'Anya', agent: 'Omen', role: 'Controller', utilTypes: ['smoke', 'flash'] },
        { name: 'Lukas', agent: 'Fade', role: 'Initiator', utilTypes: ['recon'] },
        { name: 'Mila', agent: 'Raze', role: 'Duelist', utilTypes: ['molly'] },
        { name: 'Niko', agent: 'Viper', role: 'Controller', utilTypes: ['smoke', 'molly'] },
      ],
    },
    teamB: {
      tag: 'OBS',
      name: 'Obsidian',
      roster: [
        { name: 'Kova', agent: 'Yoru', role: 'Duelist', aggression: 0.67, utilTypes: ['flash'] },
        { name: 'Emil', agent: 'Omen', role: 'Controller', utilTypes: ['smoke', 'flash'] },
        { name: 'Freya', agent: 'Fade', role: 'Initiator', utilTypes: ['recon'] },
        { name: 'Dante', agent: 'Breach', role: 'Initiator', utilTypes: ['flash', 'molly'] },
        { name: 'Tove', agent: 'Vyse', role: 'Sentinel', utilTypes: ['trap', 'flash'] },
      ],
    },
    anchors: [
      { side: 'DEF', zone: 'C Mound Bend', x: 805, y: 295, aimX: 795, aimY: 545, phase: 'early', baseFkRate: 0.66 },
      { side: 'DEF', zone: 'A Stairs', x: 245, y: 385, aimX: 185, aimY: 575, phase: 'early', baseFkRate: 0.6 },
      { side: 'DEF', zone: 'B Upper', x: 500, y: 335, aimX: 505, aimY: 560, phase: 'mid', baseFkRate: 0.54 },
      { side: 'ATK', zone: 'A Rubble', x: 185, y: 585, aimX: 235, aimY: 365, phase: 'early', baseFkRate: 0.51 },
      { side: 'ATK', zone: 'C Lobby', x: 790, y: 635, aimX: 805, aimY: 335, phase: 'mid', baseFkRate: 0.55 },
    ],
    utilSpots: [
      { side: 'DEF', type: 'molly', ability: 'Paint Shells', zone: 'A Rubble', x: 185, y: 470, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'smoke', ability: 'Poison Cloud', zone: 'C Mound', x: 795, y: 430, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'trap', ability: 'Trademark', zone: 'B Main', x: 505, y: 495, phase: 'early', blocksOp: false },
      { side: 'ATK', type: 'recon', ability: 'Haunt', zone: 'A Rubble', x: 215, y: 410, phase: 'early', blocksOp: true },
      { side: 'ATK', type: 'flash', ability: 'Paranoia', zone: 'A Stairs', x: 240, y: 395, phase: 'early', blocksOp: true },
      { side: 'ATK', type: 'smoke', ability: 'Dark Cover', zone: 'C Waterfall', x: 665, y: 315, phase: 'mid', blocksOp: true },
      { side: 'ATK', type: 'molly', ability: 'Snake Bite', zone: 'C Site Default', x: 805, y: 255, phase: 'late', blocksOp: false },
    ],
  }),
  buildSeries({
    id: 'pac-bind-showmatch',
    title: 'Kaze Pacific vs Zenith GC — Map 1 (Bind)',
    league: 'Mixed Showmatch Benchmark',
    map: 'Bind',
    date: '2026-12-04',
    seed: 882113,
    teamA: {
      tag: 'KAZ',
      name: 'Kaze Pacific',
      roster: [
        { name: 'Renji', agent: 'Chamber', role: 'Sentinel', aggression: 0.49, utilTypes: ['trap'] },
        { name: 'Mei', agent: 'Brimstone', role: 'Controller', utilTypes: ['smoke', 'molly'] },
        { name: 'Haru', agent: 'Viper', role: 'Controller', utilTypes: ['smoke', 'molly'] },
        { name: 'Jin', agent: 'Skye', role: 'Initiator', utilTypes: ['flash', 'recon'] },
        { name: 'Sora', agent: 'Raze', role: 'Duelist', utilTypes: ['molly'] },
      ],
    },
    teamB: {
      tag: 'ZEN',
      name: 'Zenith GC',
      roster: [
        { name: 'Aria', agent: 'Jett', role: 'Duelist', aggression: 0.56, utilTypes: ['smoke'] },
        { name: 'Nadia', agent: 'Brimstone', role: 'Controller', utilTypes: ['smoke', 'molly'] },
        { name: 'Faye', agent: 'Gekko', role: 'Initiator', utilTypes: ['flash', 'recon', 'molly'] },
        { name: 'Kiki', agent: 'Viper', role: 'Controller', utilTypes: ['smoke', 'molly'] },
        { name: 'Tami', agent: 'Cypher', role: 'Sentinel', utilTypes: ['trap', 'smoke'] },
      ],
    },
    anchors: [
      { side: 'DEF', zone: 'B Long Garden', x: 155, y: 265, aimX: 150, aimY: 560, phase: 'early', baseFkRate: 0.71 },
      { side: 'DEF', zone: 'A Heaven / Lamps', x: 615, y: 295, aimX: 645, aimY: 545, phase: 'early', baseFkRate: 0.62 },
      { side: 'DEF', zone: 'A Showers Exit', x: 830, y: 280, aimX: 840, aimY: 530, phase: 'mid', baseFkRate: 0.59 },
      { side: 'ATK', zone: 'B Fountain', x: 150, y: 635, aimX: 155, aimY: 295, phase: 'early', baseFkRate: 0.5 },
      { side: 'ATK', zone: 'A Short Cubby', x: 650, y: 580, aimX: 620, aimY: 300, phase: 'mid', baseFkRate: 0.48 },
    ],
    utilSpots: [
      { side: 'DEF', type: 'smoke', ability: 'Sky Smoke', zone: 'B Long', x: 150, y: 410, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'smoke', ability: 'Poison Cloud', zone: 'A Showers', x: 840, y: 410, phase: 'early', blocksOp: false },
      { side: 'DEF', type: 'trap', ability: 'Trapwire', zone: 'Hookah', x: 315, y: 415, phase: 'early', blocksOp: false },
      { side: 'ATK', type: 'recon', ability: 'Trailblazer', zone: 'B Long', x: 150, y: 375, phase: 'early', blocksOp: true },
      { side: 'ATK', type: 'flash', ability: 'Guiding Light', zone: 'A Short', x: 645, y: 425, phase: 'early', blocksOp: true },
      { side: 'ATK', type: 'smoke', ability: 'Sky Smoke', zone: 'A Heaven', x: 705, y: 170, phase: 'mid', blocksOp: true },
      { side: 'ATK', type: 'molly', ability: 'Incendiary', zone: 'A Truck Post-Plant', x: 760, y: 270, phase: 'late', blocksOp: false },
    ],
  }),
];

/**
 * Sample GRID Esports `seriesState`-compatible VALORANT payload for instant importer verification.
 */
export const SAMPLE_GRID_PAYLOAD = {
  seriesState: {
    id: 'grid-val-2749102',
    title: { nameShortened: 'val' },
    tournament: { name: 'VCT / GC Sample GRID Import' },
    startedAt: '2026-12-05T18:00:00Z',
    games: [
      {
        sequenceNumber: 1,
        map: { name: 'Ascent' },
        teams: [
          {
            name: 'CloudLine Sample',
            code: 'CLN',
            score: 3,
            players: [
              { name: 'Astraea', character: { name: 'Jett' } },
              { name: 'Boreal', character: { name: 'Omen' } },
              { name: 'Cygnus', character: { name: 'Sova' } },
            ],
          },
          {
            name: 'Rival Five Sample',
            code: 'RVL',
            score: 1,
            players: [
              { name: 'Kestrel', character: { name: 'Chamber' } },
              { name: 'Vesper', character: { name: 'Killjoy' } },
            ],
          },
        ],
        segments: [
          {
            sequenceNumber: 1,
            winnerCode: 'CLN',
            endReason: 'elimination',
            sideA: 'DEF',
            econA: 4950,
            econB: 4300,
            operatorEvents: [
              {
                team: 'CLN',
                player: 'Astraea',
                agent: 'Jett',
                side: 'DEF',
                zone: 'B Main Lane',
                x: 785,
                y: 295,
                aimX: 785,
                aimY: 530,
                timeSec: 12,
                firstKill: true,
                kills: 2,
                rePeeked: false,
                survived: true,
              },
            ],
            abilities: [
              { team: 'RVL', player: 'Kestrel', agent: 'Chamber', side: 'ATK', type: 'trap', ability: 'Trademark', zone: 'A Lobby', x: 225, y: 705, timeSec: 6, trapTriggered: true },
              { team: 'CLN', player: 'Boreal', agent: 'Omen', side: 'DEF', type: 'smoke', ability: 'Dark Cover', zone: 'A Main Choke', x: 195, y: 400, timeSec: 8, delaySec: 15 },
              { team: 'CLN', player: 'Cygnus', agent: 'Sova', side: 'DEF', type: 'recon', ability: 'Recon Bolt', zone: 'B Main', x: 785, y: 495, timeSec: 9, assistedKill: true },
            ],
          },
          {
            sequenceNumber: 2,
            winnerCode: 'CLN',
            endReason: 'spike_defused',
            sideA: 'DEF',
            econA: 6400,
            econB: 5100,
            operatorEvents: [
              {
                team: 'CLN',
                player: 'Astraea',
                agent: 'Jett',
                side: 'DEF',
                zone: 'A Rafters',
                x: 300,
                y: 155,
                aimX: 195,
                aimY: 425,
                timeSec: 16,
                buyKind: 'saved',
                firstKill: true,
                kills: 1,
                rePeeked: false,
                survived: true,
              },
              {
                team: 'RVL',
                player: 'Kestrel',
                agent: 'Chamber',
                side: 'ATK',
                zone: 'Mid Top',
                x: 520,
                y: 635,
                aimX: 465,
                aimY: 380,
                timeSec: 21,
                firstDeath: true,
                rePeeked: true,
                survived: false,
              },
            ],
            abilities: [
              { team: 'CLN', player: 'Boreal', agent: 'Omen', side: 'DEF', type: 'flash', ability: 'Paranoia', zone: 'A Main', x: 195, y: 440, timeSec: 32, assistedKill: true, blockedOpLine: true },
            ],
          },
          {
            sequenceNumber: 3,
            winnerCode: 'RVL',
            endReason: 'spike_detonated',
            sideA: 'DEF',
            econA: 5600,
            econB: 5800,
            operatorEvents: [
              {
                team: 'CLN',
                player: 'Astraea',
                agent: 'Jett',
                side: 'DEF',
                zone: 'Mid Market',
                x: 615,
                y: 320,
                aimX: 485,
                aimY: 560,
                timeSec: 34,
                firstDeath: true,
                rePeeked: true,
                survived: false,
              },
            ],
            abilities: [
              { team: 'RVL', player: 'Vesper', agent: 'Killjoy', side: 'ATK', type: 'molly', ability: 'Nanoswarm', zone: 'A Gen', x: 255, y: 225, timeSec: 74, delaySec: 6.5 },
            ],
          },
          {
            sequenceNumber: 4,
            winnerCode: 'CLN',
            endReason: 'time_expired',
            sideA: 'DEF',
            econA: 5200,
            econB: 4800,
            operatorEvents: [
              {
                team: 'CLN',
                player: 'Astraea',
                agent: 'Jett',
                side: 'DEF',
                zone: 'B Main Lane',
                x: 790,
                y: 290,
                aimX: 785,
                aimY: 535,
                timeSec: 11,
                firstKill: true,
                kills: 1,
                rePeeked: false,
                survived: true,
              },
            ],
            abilities: [
              { team: 'CLN', player: 'Boreal', agent: 'Omen', side: 'DEF', type: 'smoke', ability: 'Dark Cover', zone: 'B Main Garage', x: 785, y: 505, timeSec: 14, delaySec: 15, blockedOpLine: true },
            ],
          },
        ],
      },
    ],
  },
};
