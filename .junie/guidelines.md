# OpScout VAL — JetBrains & Junie Engineering Guidelines

## Stack & Constraints
- Pure ESM JavaScript (`"type": "module"`, Node.js `>= 20`), **zero runtime npm dependencies**.
- Static browser-native UI deployable directly to GitHub Pages subpaths: **always use relative `./` asset URLs** (never root-absolute `/styles.css` or `/src/...`).
- Keep all dynamic HTML rendering strictly escaped via `esc()` in `src/ui/app.mjs`.
- Preserve explicit dataset provenance labels (`synthetic_benchmark` vs `grid_imported`) across all views and exported reports.

## Architecture
- `src/core/maps.mjs` — Vector geometry, bombsites, chokes, and callouts for 6 competitive maps (`Ascent`, `Haven`, `Split`, `Bind`, `Lotus`, `Sunset`).
- `src/core/datasets.mjs` — Pro-style VCT & Game Changers benchmark match packs + sample GRID `seriesState` fixture.
- `src/core/operator-engine.mjs` — Logistic Operator buy-round probability estimator, spatial anchor clustering, re-peek discipline scoring, and counter-strat recommender.
- `src/core/utility-engine.mjs` — 2D Gaussian KDE heatmap grid builder, flash/smoke/trap/molly efficiency metrics, and interactive placement scorer.
- `src/core/grid-importer.mjs` — Client-side GRID `seriesState` / event JSON importer and normalizer.
- `src/core/exporter.mjs` — Coach Prep Brief exporters (Markdown, JSON, RFC-4180 formula-safe CSV).
- `src/ui/app.mjs` — 5-tab browser coaching console.
- `server.mjs` — Hardened local static server (`PUBLIC_DIR + path.sep` traversal guard, `.git` block, `nosniff`).

## Verification Commands
- Syntax check: `npm run check`
- Deterministic CI tests: `OFFLINE=1 npm test`
- Full tests (incl. optional `valorant-api.com` check): `npm test`
- CLI brief smoke test: `OFFLINE=1 npm run demo:brief`
