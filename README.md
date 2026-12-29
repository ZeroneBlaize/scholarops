# ScholarOps (v1.1.0)

![ScholarOps Social Banner](./public/og-image.png)

> **100% Zero-AI, offline-first A-to-Z research, journal & conference workflow hub combining 7 original modular ScholarOps skills, a 46-entry attributed registry (no third-party skill redistribution), CFP & 30–90 day fallback radar, predatory/APC screener, 12-rule LaTeX/arXiv desk-reject linter, rebuttal defensive-tone checker, editorial letter builder, CRediT/Green-OA matrix, camera-ready guardrail, travel-grant stack, `#BetterPoster` & booth scorer, and unified Node CLI.**

- **Live Hub App (PWA):** https://zeroneblaize.github.io/scholarops/
- **Privacy:** Runs 100% locally in your browser or Node runtime. Unpublished manuscripts never leave your machine.
- **Attribution:** All third-party/community skills are referenced by manifest with full credits in [CREDITS.md](./CREDITS.md) (`redistribute: false`).

## Preview

![ScholarOps Desktop Preview](./docs/screenshots/desktop.png)

*Responsive layout verified at `390×844` mobile viewport with zero page-level horizontal overflow, plus light and dark mode themes.*

## Ecosystem Overview (`46` Entries, `8/8` Local CLIs)

- **7 Original Modular Skills (`skills/`):**
  - `venue-cfp-radar` (Stage A) · `project-to-paper-mapper` (Stage B) · `experiment-evidence-matrix` (Stage D) · `preflight-gate-runner` (Stage F) · `submission-ethics-kit` (Stage G) · `conference-stand-and-poster-kit` (Stage I) · `scholarops-router` (Stage Z)
- **All 7 passed NVIDIA `skillspector` (`0/100 LOW`, zero findings).**
- **29 Upstream + 2 Workspace Skills:** Referenced with attribution and SHA-256 backup/update checks (`skills status`, `skills backup`, `skills check-updates`).
- **8 Zero-AI Deterministic Tools:** `figpreflight`, `tableproof`, `symbollint`, `reprogate`, `rebuttalgrid`, `paperpack`, `qartodlab`, and `tamperlint`.

## CLI Usage

```bash
# Registry, backup & update checks
node bin/scholarops.mjs skills status
node bin/scholarops.mjs skills check-updates
node bin/scholarops.mjs skills backup
node bin/scholarops.mjs skills install-local

# CFP radar + community ccf-deadlines / ai-deadlines YAML import + .ics
node bin/scholarops.mjs cfp --similar neurips --window-days 90 --ics cfp.ics
node bin/scholarops.mjs cfp --import ccf-deadlines.yml

# Deterministic desk-reject lint (12 rules) & unified gate scorecard (includes arxiv-check)
node bin/scholarops.mjs lint-tex paper.tex --target icml --blind
node bin/scholarops.mjs gate ./paper-dir --target icml --blind --out scorecard.md

# Reddit-audited v1.1 guardrails
node bin/scholarops.mjs vet-venue --days 7 --withdrawal-fee --fake-metric
node bin/scholarops.mjs arxiv-check ./paper-dir --fail-on fail
node bin/scholarops.mjs lint-rebuttal response.md --fail-on fail

# Portfolio radar scanning sibling repos for publishability
node bin/scholarops.mjs scan-projects
```

## Development & Verification

```bash
npm install
npm run verify
```

## License

MIT License — Sahil Deshpande (`zeroneblaize+github@gmail.com`)
