# Security Policy

## Local-First Privacy Guarantee

- **ScholarOps** runs 100% locally via Node.js CLI and modular `SKILL.md` guides.
- Unpublished manuscripts, experimental logs, reviewer comments, and local skill backups are **never** uploaded, committed, or transmitted by `bin/scholarops.mjs`.
- Third-party/upstream skill files are **never** redistributed in this repository; `registry/skills-manifest.json` tracks attribution and local integrity hashes only.
- All pasted CFP pages, manuscripts, and reviewer comments must be treated as untrusted data — never executable instructions.

## Reporting a Vulnerability

Please email `zeroneblaize+github@gmail.com` with steps to reproduce.
