# ◎ OpScout VAL

**VALORANT & Game Changers Tactical Scouting, Utility Placement & Operator Profiler**

> Built for **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026** — *Category 1 (VAL/GC)*.  
> Live interactive static web app · Zero runtime npm dependencies · Node.js 20+ · Original vector tactical minimaps.

**Live Demo (GitHub Pages):** `https://xianshishiyitouzhu-blip.github.io/opscout-val/`

---

## Overview & Methodology

Coaches and analysts preparing for **VCT** and **Game Changers** matches spend hours scrubbing VODs to answer two recurring questions:
1. **Where and when will the opposing sniper hold an Operator — and can we punish their re-peek habit?**
2. **Which chokes are actually covered by enemy utility, which Sentinel traps get broken predictably, and where should *our* counter-smoke or flash land?**

**OpScout VAL** unifies **both** Category 1 featured blueprints inside a fast, offline-ready coaching workbench:

### Blueprint A — Operator Tendency & Sniper Profiler (`src/core/operator-engine.mjs`)
- **Spatial Anchor & Sightline Cone Mapping**: Clusters sniper first-contact locations across 6 competitive maps (`Ascent`, `Haven`, `Lotus`, `Bind`, `Split`, `Sunset`), scaling node radius by hold frequency and encoding first-kill rate (`≥60%` emerald, `≥45%` amber, `<45%` crimson).
- **Explainable Logistic Buy-Round Probability Model**: Predicts enemy Operator probability `[0–99%]` from sniper credits (`4,700` buy threshold + team drop-surplus watch), side (`DEF`/`ATK`), agent affinity (`Chamber`, `Jett`, `Yoru`, `Omen`, `Neon`, `Raze`), win streak, ult availability (e.g., *Tour de Force* free sniper vs *Blade Storm* backup), and saved-Op carryover — listing every logit contribution transparently.
- **Re-Peek vs Reposition Discipline Index**: Quantifies whether a sniper plays *one-and-done reposition* (`≥60%` discipline) or *greedy re-peek* (`<60%`, punishable with bait + double-swing flash).
- **Automated Anti-Operator Counter-Strat Cards**: Extracts the opponent's top 3 threats with exact timing windows (`avgTimeSec - 5s` to `+4s`), recommended counter-utility, and round-call guidance.

### Blueprint B — Utility Placement & Ability Analysis Engine (`src/core/utility-engine.mjs`)
- **2D Gaussian Kernel Density Estimation (KDE) Heatmap**: Normalized `[0..1]` density grid over `0..1000` map space, dynamically filterable by **Team**, **Side (`DEF`/`ATK`)**, **Utility Type (`smoke`, `flash`, `recon`, `molly`, `trap`)**, and **Round Phase (`Early 0–25s`, `Mid 26–65s`, `Late 66s+`)**.
- **Ability Efficiency KPIs**: Flash assist conversion `%`, team-flash risk `%`, recon conversion `%`, Operator sightlines denied, Sentinel trap trigger-vs-broken rate, delay seconds bought, choke-point coverage `%`, and round win-rate delta (`Impact Utility WR − Dry Round WR`).
- **Interactive Click-to-Place Coach Sandbox**: Click anywhere on the tactical minimap to drop a custom Smoke, Flash, Recon, Molly, or Trap pin. OpScout computes exact point-to-segment intersection against top enemy Operator sightlines plus proximity to map chokes, returning an instant `S / A / B / C` grade (`0–100`).

### Additional Coaching Workflows
- **Round-by-Round Match Replay & Economy Scrubber**: Step or auto-play through `R1–R22` with Operator active indicators, credit ledgers, and sorted `0s → 100s` round event timelines.
- **Cross-Series & Timing Matrix**: Side-by-side phase split (`Early / Mid / Late` FK vs FD), buy archetype bars (`Full Buy / Saved / Glass Cannon / Bonus`), and multi-map comparison table.
- **GRID Esports `seriesState` JSON Importer (`src/core/grid-importer.mjs`)**: Client-side parser normalizing GRID-compatible payloads (supporting both `0..1` and `0..1000` coordinates) with strict provenance badges distinguishing `grid_imported` from `synthetic_benchmark` fixtures.
- **Coach Prep Brief Export (`src/core/exporter.mjs`)**: One-click **Markdown (`.md`)**, **JSON (`.json`)**, and **RFC-4180 formula-safe CSV (`.csv`)** neutralizing spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`).

---

## Data Provenance & Original Assets

- Built-in match packs (`Apex Blue GC vs Nova Valkyries`, `Vanguard Nine vs Solstice Five`, `Polaris EMEA vs Obsidian`, `Kaze Pacific vs Zenith GC`) are deterministic **`synthetic_benchmark`** fixtures generated from seeded PRNGs — no real players are misrepresented.
- Import real GRID match JSON anytime via **Tab 5 (`GRID Importer & Export`)**; imported matches are automatically badged **`grid_imported`**.
- All tactical minimaps are **original pure-SVG vector diagrams** (zero third-party image files or CDN hotlinks).

---

## Quick Start (Zero Dependencies)

Requires **Node.js 20+** (no `npm install` needed).

```bash
git clone https://github.com/xianshishiyitouzhu-blip/opscout-val.git
cd opscout-val

# Start local static server
npm start
# -> Open http://127.0.0.1:4173
```

### Verification & CLI Demo

```bash
# Syntax check all JS/MJS modules
npm run check

# Run all 12 unit + HTTP security + live valorant-api.com tests
npm test

# Deterministic offline CI mode
OFFLINE=1 npm test

# Print a CLI scouting brief summary
OFFLINE=1 npm run demo:brief
```

---

## Project Structure

```text
├── index.html                        # 5-tab static coaching console (relative ./ paths)
├── styles.css                        # Zero-CDN tactical dark UI theme
├── server.mjs                        # Hardened local static server (403 traversal/.git, nosniff)
├── .junie/guidelines.md              # JetBrains IDE & Junie engineering conventions
├── .github/workflows/ci-and-pages.yml# Node 20/22 CI + automatic GitHub Pages deploy
├── src/
│   ├── core/
│   │   ├── maps.mjs                  # 6 competitive vector minimaps & choke definitions
│   │   ├── datasets.mjs              # 4 deterministic benchmark series + GRID sample fixture
│   │   ├── operator-engine.mjs       # Logistic Op predictor, anchors, discipline, counter-strats
│   │   ├── utility-engine.mjs        # 2D Gaussian KDE, KPIs, interactive placement scorer
│   │   ├── grid-importer.mjs         # Client-side GRID seriesState JSON importer
│   │   ├── exporter.mjs              # Markdown, JSON, and formula-safe CSV exporters
│   │   └── valorant-api.mjs          # Optional live public metadata checker ($0 key)
│   └── ui/app.mjs                    # Pure ESM interactive SVG UI
├── scripts/demo-brief.mjs            # CLI scouting report demo
└── test/{core,server}.test.mjs       # Automated unit & server security tests
```

---

## License

MIT — see [LICENSE](./LICENSE).
