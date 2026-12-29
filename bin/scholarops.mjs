#!/usr/bin/env node
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readTextClean(filePath) {
  return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
}

function readJsonClean(filePath) {
  return JSON.parse(readTextClean(filePath));
}

function getFlag(args, name, fallback = null) {
  const idx = args.indexOf(name);
  return idx !== -1 && args[idx + 1] !== undefined ? args[idx + 1] : fallback;
}

function hashDir(dirPath) {
  const hash = crypto.createHash('sha256');
  let fileCount = 0;
  function walk(cur) {
    const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === '.backup') continue;
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) {
        fileCount += 1;
        hash.update(path.relative(dirPath, full));
        hash.update(fs.readFileSync(full));
      }
    }
  }
  walk(dirPath);
  return { sha256: hash.digest('hex'), fileCount };
}

function resolveEntryPath(entry, workspaceDir) {
  if (entry.tier === 'upstream') return path.join(os.homedir(), entry.localRelPath);
  if (entry.tier === 'scholarops') return path.join(REPO_ROOT, entry.localRelPath);
  return path.join(workspaceDir, entry.localRelPath);
}

function loadManifest() {
  return readJsonClean(path.join(REPO_ROOT, 'registry', 'skills-manifest.json'));
}

function loadVenues() {
  return readJsonClean(path.join(REPO_ROOT, 'registry', 'venues-starter.json'));
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDirRecursive(s, d);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}

function circularMonthDistance(a, b) {
  const diff = Math.abs(a - b);
  return Math.min(diff, 12 - diff);
}

/**
 * Parses imported JSON venue arrays or community ccfddl/ccf-deadlines & ai-deadlines YAML feeds.
 */
function parseImportedVenues(filePath) {
  const raw = readTextClean(filePath).trim();
  if (!raw) return [];
  if (raw.startsWith('[') || raw.startsWith('{')) {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : (parsed.venues || []);
    return list.map((v, i) => ({
      id: String(v.id || v.title || `custom-${i + 1}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      name: String(v.name || v.title || `Custom Venue ${i + 1}`),
      kind: v.kind || 'conference',
      domain: v.domain || 'cs',
      tier: v.tier || 'Imported',
      typicalDeadlineMonth: v.typicalDeadlineMonth ?? 'rolling',
      typicalNoticeMonth: v.typicalNoticeMonth ?? null,
      blindPolicy: v.blindPolicy || 'double-blind',
      pageLimit: v.pageLimit || 'check CFP',
      apcModel: v.apcModel || 'free',
      tags: Array.isArray(v.tags) ? v.tags : ['imported'],
      similarIds: Array.isArray(v.similarIds) ? v.similarIds : [],
      cfpNote: v.link ? `Verify exact current-year AoE date on official CFP page (${v.link}).` : 'Verify exact current-year AoE date on official CFP page.',
    }));
  }

  // Zero-dependency YAML parser handling both flat ai-deadlines and nested ccfddl/ccf-deadlines schemas
  const items = [];
  let cur = null;
  const flush = () => {
    if (cur && (cur.title || cur.name)) {
      const id = String(cur.title || cur.name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      const dlMatch = String(cur.deadline || '').match(/(\d{4})-(\d{2})-/);
      const month = dlMatch ? Number(dlMatch[2]) : 'rolling';
      const subRaw = String(cur.sub || cur.domain || 'cs').toLowerCase();
      const domain = /clim|earth|geo/.test(subRaw) ? 'climate' : /iot|hard|emb|eda/.test(subRaw) ? 'hardware' : 'cs';
      items.push({
        id: id || `imp-${items.length + 1}`,
        name: String(cur.description || cur.name || cur.title),
        kind: 'conference',
        domain,
        tier: cur.rank ? `Imported (${cur.rank})` : 'Imported',
        typicalDeadlineMonth: month,
        typicalNoticeMonth: null,
        blindPolicy: 'double-blind',
        pageLimit: 'check CFP',
        apcModel: 'free',
        tags: ['imported', subRaw],
        similarIds: [],
        cfpNote: cur.link
          ? `Verify exact current-year AoE date on official CFP page (${cur.link}).`
          : 'Verify exact current-year AoE date on official CFP page.',
      });
    }
    cur = null;
  };

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    // Start a new venue record ONLY on indent-0 list items so nested confs/timeline entries attach to current venue
    const topItem = line.match(/^-\s+([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (topItem) {
      flush();
      cur = {};
      cur[topItem[1].toLowerCase()] = topItem[2].trim().replace(/^["']|["']$/g, '');
      continue;
    }
    if (!cur) continue;
    const kv = line.match(/^\s+(?:-\s+)?([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    const k = kv[1].toLowerCase();
    const val = kv[2].trim().replace(/^["']|["']$/g, '');
    if (!val) continue;
    if (k === 'ccf' || k === 'core') cur.rank = val;
    else if (k === 'deadline' && /(\d{4})-(\d{2})-/.test(val)) cur.deadline = val;
    else if (k === 'link' && !cur.link) cur.link = val;
    else if (!cur[k]) cur[k] = val;
  }
  flush();
  return items;
}

function buildIcs(venues) {
  const year = new Date().getUTCFullYear();
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ScholarOps//CFP Radar//EN',
    'CALSCALE:GREGORIAN',
  ];
  for (const v of venues) {
    if (typeof v.typicalDeadlineMonth !== 'number') continue;
    const m = String(v.typicalDeadlineMonth).padStart(2, '0');
    const targetYear = v.typicalDeadlineMonth < (new Date().getUTCMonth() + 1) ? year + 1 : year;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${v.id}-${targetYear}@scholarops.local`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${targetYear}${m}15`,
      `SUMMARY:[Verify AoE] ${v.name} (${v.tier})`,
      `DESCRIPTION:${v.kind} | ${v.blindPolicy} | ${v.pageLimit} | ${v.cfpNote}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

function detectPreflightTools(workspaceDir) {
  const tamperExe = path.join(workspaceDir, '.venv', 'Scripts', 'tamperlint.exe');
  const tamperDir = path.join(workspaceDir, 'tamperlint', 'pyproject.toml');
  const specs = [
    { id: 'figpreflight', cli: path.join(workspaceDir, 'figpreflight', 'cli', 'src', 'figpreflight', 'cli.py'), cmd: 'PYTHONPATH=figpreflight/cli/src python -m figpreflight.cli check <fig.pdf>', url: 'https://zeroneblaize.github.io/figpreflight/' },
    { id: 'tableproof', cli: path.join(workspaceDir, 'tableproof', 'bin', 'tableproof.mjs'), cmd: 'node tableproof/bin/tableproof.mjs check <paper.tex>', url: 'https://zeroneblaize.github.io/tableproof/' },
    { id: 'symbollint', cli: path.join(workspaceDir, 'symbollint', 'bin', 'symbollint.mjs'), cmd: 'node symbollint/bin/symbollint.mjs check <paper.tex>', url: 'https://zeroneblaize.github.io/symbollint/' },
    { id: 'reprogate', cli: path.join(workspaceDir, 'reprogate', 'bin', 'reprogate.mjs'), cmd: 'node reprogate/bin/reprogate.mjs audit <dir>', url: 'https://zeroneblaize.github.io/reprogate/' },
    { id: 'rebuttalgrid', cli: path.join(workspaceDir, 'rebuttalgrid', 'bin', 'rebuttalgrid.mjs'), cmd: 'node rebuttalgrid/bin/rebuttalgrid.mjs audit <v1> <v2> <matrix.json>', url: 'https://zeroneblaize.github.io/rebuttalgrid/' },
    { id: 'paperpack', cli: path.join(workspaceDir, 'paperpack', 'bin', 'paperpack.mjs'), cmd: 'node paperpack/bin/paperpack.mjs audit <paper.tex>', url: 'https://zeroneblaize.github.io/paperpack/' },
    { id: 'qartodlab', cli: path.join(workspaceDir, 'qartodlab', 'bin', 'qartodlab.mjs'), cmd: 'node qartodlab/bin/qartodlab.mjs check <sensor.csv> --fail-on fail', url: 'https://zeroneblaize.github.io/qartodlab/' },
    { id: 'tamperlint', cli: fs.existsSync(tamperExe) ? tamperExe : tamperDir, cmd: 'tamperlint check --staged --fail-on high', url: null },
  ];
  return specs.map((s) => ({
    ...s,
    availableLocally: fs.existsSync(s.cli),
  }));
}

function lintManuscript(text, { targetVenue = null, blind = false } = {}) {
  const findings = [];
  const lines = text.split(/\r?\n/);

  const rivalKeywords = {
    icml: ['neurips', 'iclr', 'acl'],
    neurips: ['icml', 'iclr', 'cvpr'],
    iclr: ['neurips', 'icml', 'acl'],
    'ieee-tse': ['springer', 'elsevier', 'mdpi', 'acm trans'],
    gmd: ['ieee access', 'mdpi', 'neurips'],
    'agu-fall': ['egu general', 'ams annual'],
  };

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine.replace(/(^|[^\\])%.*$/, '$1');

    if (/\b(TODO|TBD|FIXME|XXX)\b|\[INSERT\b|\\cite\{\?\}|\?\?/i.test(line)) {
      findings.push({ ruleId: 'DESK-TODO-001', severity: 'fail', line: lineNum, message: `Unresolved placeholder detected: "${rawLine.trim().slice(0, 80)}"` });
    }
    if (/\\vspace\s*\{\s*-|\\renewcommand\s*\{\s*\\baselinestretch|\\addtolength\s*\{\s*\\textheight|\\linespread\s*\{\s*0?\.[0-8]/i.test(line)) {
      findings.push({ ruleId: 'DESK-SPACE-001', severity: 'fail', line: lineNum, message: 'LaTeX spacing/margin tampering detected (common automated desk-reject trigger).' });
    }
    if (/\\(?:includegraphics|input|include|bibliography)(?:\[[^\]]*\])?\{\s*(?:\/|[A-Za-z]:[\\/])/i.test(line)) {
      findings.push({ ruleId: 'DESK-PATH-001', severity: 'fail', line: lineNum, message: 'Absolute file path detected in LaTeX include/graphics command — breaks arXiv compilation; use relative paths.' });
    }
    if (/\\usepackage\s*\[[^\]]+\]\s*\{\s*hyperref\s*\}/i.test(line)) {
      findings.push({ ruleId: 'DESK-HYPERREF-001', severity: 'warn', line: lineNum, message: 'hyperref loaded with options — risks option-clash errors on arXiv; consider \\PassOptionsToPackage{...}{hyperref} or verify \\pdfoutput=1.' });
    }
    if (/\bdata\s+(?:is|are|will be)\s+available\s+upon\s+(?:reasonable\s+)?request\b/i.test(line)) {
      findings.push({ ruleId: 'DESK-BIB-001', severity: 'warn', line: lineNum, message: 'Vague "data available upon request" statement — many journals desk-reject without a repository DOI or explicit restriction rationale.' });
    }
    if (/\\bibitem(?:\[[^\]]*\])?\{[^}]+\}/.test(line) && !/\b(19|20)\d{2}\b/.test(line)) {
      const nextChunk = lines.slice(idx, idx + 4).join(' ');
      if (!/\b(19|20)\d{2}\b/.test(nextChunk)) {
        findings.push({ ruleId: 'DESK-BIB-001', severity: 'warn', line: lineNum, message: 'Hand-typed \\bibitem entry appears to lack a 4-digit publication year — may trigger automated arXiv reference flags.' });
      }
    }
    if (targetVenue && rivalKeywords[targetVenue]) {
      for (const kw of rivalKeywords[targetVenue]) {
        if (new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'i').test(line) && !/\\cite|\\bibitem|proceedings|conference|workshop|published at|appeared in/i.test(line)) {
          findings.push({ ruleId: 'DESK-VENUE-001', severity: 'fail', line: lineNum, message: `Possible leftover venue name "${kw}" while targeting "${targetVenue}".` });
        }
      }
    }
    if (blind) {
      if (/\b(?:https?:\/\/)?(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|rb\.gy|shorturl\.at|is\.gd)\/\S+/i.test(line)) {
        findings.push({ ruleId: 'DESK-SHORTURL-001', severity: 'fail', line: lineNum, message: 'URL shortener detected in double-blind manuscript — shorteners allow click/location tracking; use an anonymized repo snapshot or official supplementary zip.' });
      }
      if (/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/i.test(line) && !/anonymous/i.test(line)) {
        findings.push({ ruleId: 'DESK-BLIND-001', severity: 'fail', line: lineNum, message: 'Non-anonymous GitHub URL found in double-blind manuscript.' });
      }
      if (/\\author\s*\{[^}]*\}/i.test(line) && !/anonymous/i.test(line)) {
        findings.push({ ruleId: 'DESK-BLIND-001', severity: 'fail', line: lineNum, message: 'Non-anonymous \\author{} block detected in double-blind mode.' });
      }
      if (/\bin our previous (work|paper|study)\b|\bwe previously (proposed|showed)\b/i.test(line)) {
        findings.push({ ruleId: 'DESK-BLIND-001', severity: 'warn', line: lineNum, message: 'Self-identifying phrasing ("in our previous work") — use third-person phrasing for double-blind review.' });
      }
    }
  });

  if (/\\documentclass/i.test(text) && !/\\begin\{abstract\}/i.test(text)) {
    findings.push({ ruleId: 'DESK-ORPHAN-001', severity: 'warn', line: 1, message: 'Missing \\begin{abstract} section.' });
  }
  if (!/limitations?|data availability|ethics/i.test(text)) {
    findings.push({ ruleId: 'DESK-ORPHAN-001', severity: 'warn', line: 1, message: 'No Limitations, Data Availability, or Ethics section detected.' });
  }

  // DESK-WORD-001: Abstract word budget check (> 300 words)
  const absMatch = text.match(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/i);
  if (absMatch) {
    const absWords = absMatch[1].replace(/\\[a-zA-Z]+\*?(\{[^}]*\})?/g, ' ').trim().split(/\s+/).filter(Boolean).length;
    if (absWords > 300) {
      findings.push({ ruleId: 'DESK-WORD-001', severity: 'warn', line: 1, message: `Abstract has ${absWords} words (> 300-word typical conference/journal budget).` });
    }
  }

  // DESK-FIGREF-001: Unreferenced \label{fig:/tab:} and broken \ref{}
  const labels = new Set();
  for (const m of text.matchAll(/\\label\{([^}]+)\}/g)) labels.add(m[1].trim());
  const refs = new Set();
  for (const m of text.matchAll(/\\(?:auto|c|C|eq)?ref\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) refs.add(part.trim());
  }
  for (const lbl of labels) {
    if (/^(fig|tab):/i.test(lbl) && !refs.has(lbl)) {
      findings.push({ ruleId: 'DESK-FIGREF-001', severity: 'warn', line: 1, message: `Unreferenced label "${lbl}" — every figure/table should be cited in body prose.` });
    }
  }
  for (const r of refs) {
    if (!labels.has(r) && !/\?/.test(r)) {
      findings.push({ ruleId: 'DESK-FIGREF-001', severity: 'fail', line: 1, message: `Broken reference \\ref{${r}} — no matching \\label{${r}} found.` });
    }
  }

  // DESK-AI-TELL-001: Zero-AI WP:AISIGNS cliché scan recommending humanizer pass
  const aiTells = ['delve into', 'in the realm of', 'pivotal role', 'tapestry of', 'testament to', 'it is worth noting that', 'comprehensive overview'];
  const lower = text.toLowerCase();
  const hits = aiTells.filter((phrase) => lower.includes(phrase));
  if (hits.length > 0) {
    findings.push({ ruleId: 'DESK-AI-TELL-001', severity: 'warn', line: 1, message: `AI-tell prose phrase(s) found (${hits.join(', ')}) — run humanizer pass.` });
  }

  return findings;
}

function evaluatePredatoryRiskCli(input) {
  const flags = [];
  let score = 0;
  if (input.hasWithdrawalFee) {
    score += 35;
    flags.push({ id: 'PRED-WITHDRAW-001', severity: 'fail', message: 'Withdrawal/retraction fee clause detected — major predatory trap.' });
  }
  if (input.promisedDays > 0 && input.promisedDays < 14) {
    score += 30;
    flags.push({ id: 'PRED-SPEED-001', severity: 'fail', message: `Sub-14-day review/acceptance turnaround (${input.promisedDays}d) is incompatible with genuine peer review.` });
  }
  if (input.usesFakeMetric) {
    score += 25;
    flags.push({ id: 'PRED-METRIC-001', severity: 'fail', message: 'Non-standard metric (Global/Universal IF, ICV) instead of Clarivate JCR / Scopus CiteScore.' });
  }
  if (input.coldInviteEmail) {
    score += 25;
    flags.push({ id: 'PRED-INVITE-001', severity: 'warn', message: 'Unsolicited cold-call invitation email — verify journal independently.' });
  }
  if (!input.verifiedIndexing) {
    score += 20;
    flags.push({ id: 'PRED-INDEX-001', severity: 'warn', message: 'Active DOAJ / COPE / Scopus / WoS indexing not yet verified (journals can be delisted).' });
  }
  if (input.apcUsd > 0 && !input.waiverAvailable) {
    score += 15;
    flags.push({ id: 'PRED-APC-001', severity: 'warn', message: `Mandatory OA APC ($${input.apcUsd}) with no confirmed institutional/fee waiver — check Hybrid vs Diamond OA alternatives.` });
  }
  if (input.scopeMismatch) {
    score += 15;
    flags.push({ id: 'PRED-SCOPE-001', severity: 'warn', message: 'Overly broad or off-topic journal scope.' });
  }
  const clamped = Math.min(100, score);
  const verdict = clamped >= 50 || flags.some((f) => f.severity === 'fail') ? 'AVOID' : clamped >= 20 ? 'VERIFY' : 'SAFE';
  return { score: clamped, verdict, flags };
}

function checkArxivBundle(targetDir) {
  const findings = [];
  let hasBib = false;
  let hasBbl = false;
  const junkNames = new Set(['.git', '.DS_Store', 'Thumbs.db']);
  const junkExt = ['.aux', '.log', '.out', '.fdb_latexmk', '.fls'];

  function walkBundle(cur) {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      if (ent.name === 'node_modules') continue;
      const full = path.join(cur, ent.name);
      const rel = path.relative(targetDir, full).replace(/\\/g, '/');
      if (junkNames.has(ent.name)) {
        findings.push({ ruleId: 'ARXIV-JUNK-001', severity: 'fail', file: rel, line: 0, message: `Remove "${rel}" before creating arXiv upload bundle.` });
        if (ent.isDirectory()) continue;
      }
      if (ent.isDirectory()) {
        walkBundle(full);
      } else if (ent.isFile()) {
        const lower = ent.name.toLowerCase();
        if (lower.endsWith('.synctex.gz') || junkExt.some((ext) => lower.endsWith(ext))) {
          findings.push({ ruleId: 'ARXIV-JUNK-001', severity: 'fail', file: rel, line: 0, message: `Remove build/junk file "${rel}" before uploading to arXiv.` });
        }
        if (lower.endsWith('.bib')) hasBib = true;
        if (lower.endsWith('.bbl')) hasBbl = true;
        if (lower.endsWith('.tex')) {
          const text = readTextClean(full);
          for (const f of lintManuscript(text)) {
            if (f.ruleId === 'DESK-PATH-001' || f.ruleId === 'DESK-HYPERREF-001' || f.ruleId === 'DESK-BIB-001') {
              findings.push({ ruleId: f.ruleId, severity: f.severity, file: rel, line: f.line, message: f.message });
            }
          }
        }
      }
    }
  }

  walkBundle(targetDir);
  if (hasBib && !hasBbl) {
    findings.push({ ruleId: 'ARXIV-BBL-001', severity: 'warn', file: '.', line: 0, message: 'Found .bib file(s) without a compiled .bbl file — arXiv requires .bbl to avoid [?] citations.' });
  }
  return findings;
}

function lintRebuttalText(text) {
  const patterns = [
    { re: /\b(reviewer misunderstood|misunderstood our|failed to read|missed the fact)\b/i, severity: 'fail', suggestion: 'Thank you for pointing out this ambiguity; we have clarified the wording on page X, lines Y-Z.' },
    { re: /\b(as we already stated|as already stated|we already explained)\b/i, severity: 'warn', suggestion: 'We apologize for the lack of clarity and have now highlighted this explicitly in Section X.' },
    { re: /\b(obviously|clearly stated|trivial|simply)\b/i, severity: 'warn', suggestion: 'Remove dismissive adverbs and cite concrete evidence or updated equation/table.' },
  ];
  const findings = [];
  text.split(/\r?\n/).forEach((line, idx) => {
    for (const pat of patterns) {
      const m = line.match(pat.re);
      if (m) findings.push({ phrase: m[0], suggestion: pat.suggestion, line: idx + 1, severity: pat.severity });
    }
  });
  const isSubstantive = text.trim().length > 80;
  const hasSummaryBlock = /summary of (major )?changes|executive summary|overview of revisions/i.test(text);
  const hasLineRefs = /\b(page|p\.|line|lines|L\d+|section|sec\.|table|fig)/i.test(text);
  let score = 100;
  for (const f of findings) score -= f.severity === 'fail' ? 20 : 12;
  if (isSubstantive && !hasSummaryBlock) score -= 10;
  if (isSubstantive && !hasLineRefs) score -= 10;
  score = Math.max(0, score);
  const verdict = findings.some((f) => f.severity === 'fail') || score < 60 ? 'FAIL' : score < 90 ? 'WARN' : 'PASS';
  return { score, verdict, findings, hasSummaryBlock, hasLineRefs };
}

function scanWorkspaceProjects(workspaceDir) {
  const skip = new Set(['node_modules', '.git', '.agents', '.venv', '.mypy_cache', '.pytest_cache', '.ruff_cache', 'graphify-out', 'skills', 'scholarops', 'Conference', 'tamperlint']);
  const dirs = fs.readdirSync(workspaceDir, { withFileTypes: true }).filter((d) => d.isDirectory() && !skip.has(d.name));
  const results = [];
  for (const d of dirs) {
    const p = path.join(workspaceDir, d.name);
    const hasReadme = fs.existsSync(path.join(p, 'README.md'));
    const hasLicense = fs.existsSync(path.join(p, 'LICENSE'));
    const hasTests = fs.existsSync(path.join(p, 'tests')) || fs.existsSync(path.join(p, 'src', 'lib', '__tests__'));
    const hasCi = fs.existsSync(path.join(p, '.github', 'workflows'));
    const hasPkg = fs.existsSync(path.join(p, 'package.json')) || fs.existsSync(path.join(p, 'pyproject.toml'));
    const isClimate = /climate|bsiso|monsoon|qartod|rf-lstm|gps|twin/i.test(d.name);
    const isHardware = /pin|hw|mcu|pcb/i.test(d.name);
    const readiness = (hasReadme ? 20 : 0) + (hasLicense ? 20 : 0) + (hasTests ? 25 : 0) + (hasCi ? 20 : 0) + (hasPkg ? 15 : 0);
    const recommendedTracks = isClimate
      ? ['ESSD / GMD', 'AGU / EGU / AMS', 'SoftwareX']
      : isHardware
        ? ['IEEE IoT-J / TIM', 'ACM SenSys / IPSN', 'JOSS']
        : readiness >= 80
          ? ['JOSS (Diamond OA)', 'SoftwareX', 'USENIX / Workshop Demo']
          : ['Workshop / Tool Track', 'Complete tests + LICENSE first'];
    results.push({ name: d.name, readiness, hasReadme, hasLicense, hasTests, hasCi, hasPkg, recommendedTracks });
  }
  return results.sort((a, b) => b.readiness - a.readiness || a.name.localeCompare(b.name));
}

const args = process.argv.slice(2);
const cmd = args[0];
const sub = args[1];

if (!cmd || cmd === '--help' || cmd === '-h') {
  console.log([
    'Usage:',
    '  scholarops skills status [--workspace <dir>] [--format text|json]',
    '  scholarops skills backup [--out <dir>] [--workspace <dir>]',
    '  scholarops skills check-updates [--workspace <dir>]',
    '  scholarops skills install-local [--target <dir>]',
    '  scholarops cfp [--domain cs|climate|hardware|interdisciplinary|all] [--similar <venue-id>] [--window-days 90] [--import <file.yml|json>] [--ics <out.ics>] [--format text|json]',
    '  scholarops preflight [--workspace <dir>] [--format text|json]',
    '  scholarops lint-tex <paper.tex|md> [--target <venue-id>] [--blind] [--format text|json] [--fail-on fail|warn|none]',
    '  scholarops vet-venue [--cold-invite] [--days <n>] [--fake-metric] [--unverified] [--withdrawal-fee] [--apc <usd>] [--waiver] [--scope-mismatch] [--format text|json] [--fail-on avoid|verify|none]',
    '  scholarops arxiv-check <dir> [--format text|json] [--fail-on fail|warn|none]',
    '  scholarops lint-rebuttal <file> [--format text|json] [--fail-on fail|warn|none]',
    '  scholarops gate <dir> [--target <venue-id>] [--blind] [--out <scorecard.md>] [--workspace <dir>] [--format text|json]',
    '  scholarops scan-projects [--workspace <dir>] [--format text|json]',
    '  scholarops init-paper "<title>" [--venue <id>] [--out <file.json>]',
  ].join('\n'));
  process.exit(0);
}

const defaultWorkspace = path.resolve(REPO_ROOT, '..');
const workspaceDir = path.resolve(getFlag(args, '--workspace', defaultWorkspace));
const format = getFlag(args, '--format', 'text');

if (cmd === 'skills') {
  const manifest = loadManifest();
  if (sub === 'status') {
    const items = manifest.entries.map((entry) => {
      const fullPath = resolveEntryPath(entry, workspaceDir);
      const exists = fs.existsSync(fullPath);
      return { id: entry.id, stage: entry.stage, tier: entry.tier, license: entry.license, redistribute: entry.redistribute, installed: exists, sourceUrl: entry.sourceUrl };
    });
    const installedCount = items.filter((i) => i.installed).length;
    if (format === 'json') {
      console.log(JSON.stringify({ total: items.length, installedCount, items }, null, 2));
    } else {
      console.log(`ScholarOps Registry: ${installedCount}/${items.length} present locally`);
      for (const i of items) {
        console.log(`  [${i.installed ? 'OK' : 'MISS'}] (${i.stage}) ${i.id} [${i.tier} | ${i.license}]`);
      }
    }
    process.exit(0);
  }

  if (sub === 'backup') {
    const outDir = path.resolve(getFlag(args, '--out', path.join(REPO_ROOT, '.backup')));
    fs.mkdirSync(outDir, { recursive: true });
    const snapshot = [];
    for (const entry of manifest.entries) {
      const fullPath = resolveEntryPath(entry, workspaceDir);
      if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isDirectory()) {
        snapshot.push({ id: entry.id, tier: entry.tier, present: false, sha256: null, fileCount: 0 });
        continue;
      }
      const { sha256, fileCount } = hashDir(fullPath);
      snapshot.push({ id: entry.id, tier: entry.tier, present: true, sha256, fileCount });
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outFile = path.join(outDir, `skills-backup-${stamp}.json`);
    fs.writeFileSync(outFile, JSON.stringify({ createdAt: new Date().toISOString(), count: snapshot.length, presentCount: snapshot.filter((s) => s.present).length, snapshot }, null, 2), 'utf8');
    console.log(`Backup manifest written: ${outFile} (${snapshot.filter((s) => s.present).length}/${snapshot.length} present)`);
    process.exit(0);
  }

  if (sub === 'check-updates') {
    const upstreamWithUrl = manifest.entries.filter((e) => e.tier === 'upstream' && e.sourceUrl);
    const localMissing = manifest.entries.filter((e) => e.tier === 'scholarops' && !fs.existsSync(resolveEntryPath(e, workspaceDir)));
    console.log(`Upstream skills with verifiable GitHub sources (${upstreamWithUrl.length}):`);
    for (const e of upstreamWithUrl) {
      console.log(`  - ${e.id} (${e.license}): ${e.sourceUrl}`);
    }
    console.log(`Note: ${manifest.entries.filter((e) => e.tier === 'upstream' && !e.sourceUrl).length} community/local skills have no pinned upstream URL (manual update check).`);
    console.log(`Original ScholarOps skills missing locally: ${localMissing.length}`);
    process.exit(0);
  }

  if (sub === 'install-local') {
    const targetDir = path.resolve(getFlag(args, '--target', path.join(workspaceDir, '.agents', 'skills')));
    const srcRoot = path.join(REPO_ROOT, 'skills');
    const skillDirs = fs.readdirSync(srcRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    const installed = [];
    for (const name of skillDirs) {
      copyDirRecursive(path.join(srcRoot, name), path.join(targetDir, name));
      installed.push(name);
    }
    console.log(`Installed ${installed.length} original ScholarOps skill(s) into ${targetDir}: ${installed.join(', ')}`);
    process.exit(0);
  }

  console.error(`Unknown skills subcommand: ${sub}`);
  process.exit(2);
}

if (cmd === 'cfp') {
  const { venues: baseVenues } = loadVenues();
  const importPath = getFlag(args, '--import', null);
  const imported = importPath ? parseImportedVenues(path.resolve(importPath)) : [];
  const venues = [...baseVenues, ...imported];
  const domain = getFlag(args, '--domain', 'all');
  const similarId = getFlag(args, '--similar', null);
  const windowDays = Math.max(1, Number(getFlag(args, '--window-days', 90)));
  const maxMonths = Math.max(1, Math.ceil(windowDays / 30));

  let selected = venues.filter((v) => domain === 'all' || v.domain === domain);
  if (similarId) {
    const base = venues.find((v) => v.id === similarId);
    if (!base) {
      console.error(`Unknown venue id: ${similarId}`);
      process.exit(2);
    }
    selected = venues
      .filter((v) => v.id !== base.id)
      .map((v) => {
        const tagOverlap = v.tags.filter((t) => base.tags.includes(t)).length;
        const explicit = base.similarIds.includes(v.id) ? 4 : 0;
        const sameDomain = v.domain === base.domain ? 2 : 0;
        const inWindow = (typeof base.typicalDeadlineMonth === 'number' && typeof v.typicalDeadlineMonth === 'number')
          ? (circularMonthDistance(base.typicalDeadlineMonth, v.typicalDeadlineMonth) <= maxMonths ? 2 : 0)
          : (v.typicalDeadlineMonth === 'rolling' ? 1 : 0);
        const score = explicit + tagOverlap * 2 + sameDomain + inWindow;
        return { ...v, similarityScore: score };
      })
      .filter((v) => v.similarityScore > 0)
      .sort((a, b) => b.similarityScore - a.similarityScore);
  }

  const icsOut = getFlag(args, '--ics', null);
  if (icsOut) {
    fs.writeFileSync(path.resolve(icsOut), buildIcs(selected), 'utf8');
  }

  if (format === 'json') {
    console.log(JSON.stringify({ count: selected.length, importedCount: imported.length, domain, similarTo: similarId, windowDays, venues: selected }, null, 2));
  } else {
    console.log(`ScholarOps CFP Radar: ${selected.length} venue(s)${imported.length ? ` (+${imported.length} imported)` : ''}${similarId ? ` similar to "${similarId}"` : ` (domain: ${domain})`}`);
    for (const v of selected) {
      const dl = v.typicalDeadlineMonth === 'rolling' ? 'rolling' : `month ${v.typicalDeadlineMonth}`;
      const sim = v.similarityScore !== undefined ? ` | score=${v.similarityScore}` : '';
      console.log(`  - ${v.id} [${v.kind} | ${v.tier} | ${dl}${sim}] ${v.name}`);
    }
    if (icsOut) console.log(`Exported ICS calendar: ${path.resolve(icsOut)}`);
    console.log('Note: Verify exact current-year AoE deadlines on official venue CFP pages.');
  }
  process.exit(0);
}

if (cmd === 'preflight') {
  const tools = detectPreflightTools(workspaceDir);
  if (format === 'json') {
    console.log(JSON.stringify({ workspaceDir, available: tools.filter((t) => t.availableLocally).length, total: tools.length, tools }, null, 2));
  } else {
    console.log(`Preflight Suite (${tools.filter((t) => t.availableLocally).length}/${tools.length} local CLIs detected):`);
    for (const t of tools) {
      console.log(`  [${t.availableLocally ? 'READY' : 'WEB'}] ${t.id} -> ${t.cmd}`);
    }
  }
  process.exit(0);
}

if (cmd === 'lint-tex') {
  const filePath = args[1];
  if (!filePath || !fs.existsSync(filePath)) {
    console.error('Error: manuscript file not found.');
    process.exit(2);
  }
  const targetVenue = getFlag(args, '--target', null);
  const blind = args.includes('--blind');
  const failOn = getFlag(args, '--fail-on', 'fail');
  const findings = lintManuscript(readTextClean(filePath), { targetVenue, blind });
  const failCount = findings.filter((f) => f.severity === 'fail').length;
  const warnCount = findings.filter((f) => f.severity === 'warn').length;
  const verdict = failCount ? 'FAIL' : warnCount ? 'WARN' : 'PASS';
  if (format === 'json') {
    console.log(JSON.stringify({ verdict, failCount, warnCount, findings }, null, 2));
  } else {
    console.log(`[${verdict}] ${filePath}: ${failCount} fail, ${warnCount} warn`);
    for (const f of findings) console.log(`  - ${f.ruleId} (L${f.line}): ${f.message}`);
  }
  if (failOn === 'fail' && failCount > 0) process.exit(1);
  if (failOn === 'warn' && findings.length > 0) process.exit(1);
  process.exit(0);
}

if (cmd === 'vet-venue') {
  const input = {
    coldInviteEmail: args.includes('--cold-invite'),
    promisedDays: Number(getFlag(args, '--days', 0)) || 0,
    usesFakeMetric: args.includes('--fake-metric'),
    verifiedIndexing: !args.includes('--unverified'),
    hasWithdrawalFee: args.includes('--withdrawal-fee'),
    apcUsd: Number(getFlag(args, '--apc', 0)) || 0,
    waiverAvailable: args.includes('--waiver'),
    scopeMismatch: args.includes('--scope-mismatch'),
  };
  const failOn = getFlag(args, '--fail-on', 'none');
  const res = evaluatePredatoryRiskCli(input);
  if (format === 'json') {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(`[${res.verdict}] Predatory/APC Risk Score: ${res.score}/100`);
    for (const f of res.flags) console.log(`  - ${f.id} (${f.severity}): ${f.message}`);
  }
  if (failOn === 'avoid' && res.verdict === 'AVOID') process.exit(1);
  if (failOn === 'verify' && res.verdict !== 'SAFE') process.exit(1);
  process.exit(0);
}

if (cmd === 'arxiv-check') {
  const targetDir = path.resolve(args[1] || '.');
  if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
    console.error('Error: target directory not found.');
    process.exit(2);
  }
  const failOn = getFlag(args, '--fail-on', 'fail');
  const findings = checkArxivBundle(targetDir);
  const failCount = findings.filter((f) => f.severity === 'fail').length;
  const warnCount = findings.filter((f) => f.severity === 'warn').length;
  const verdict = failCount > 0 ? 'FAIL' : warnCount > 0 ? 'WARN' : 'PASS';
  if (format === 'json') {
    console.log(JSON.stringify({ verdict, failCount, warnCount, findings }, null, 2));
  } else {
    console.log(`[${verdict}] arXiv bundle check (${targetDir}): ${failCount} fail, ${warnCount} warn`);
    for (const f of findings) console.log(`  - ${f.ruleId} (${f.file}${f.line ? `:L${f.line}` : ''}): ${f.message}`);
  }
  if (failOn === 'fail' && failCount > 0) process.exit(1);
  if (failOn === 'warn' && findings.length > 0) process.exit(1);
  process.exit(0);
}

if (cmd === 'lint-rebuttal') {
  const filePath = args[1];
  if (!filePath || !fs.existsSync(filePath)) {
    console.error('Error: rebuttal file not found.');
    process.exit(2);
  }
  const failOn = getFlag(args, '--fail-on', 'fail');
  const res = lintRebuttalText(readTextClean(filePath));
  if (format === 'json') {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(`[${res.verdict}] Rebuttal Tone Score: ${res.score}/100 (summary=${res.hasSummaryBlock ? 'yes' : 'no'}, lineRefs=${res.hasLineRefs ? 'yes' : 'no'})`);
    for (const f of res.findings) console.log(`  - L${f.line} (${f.severity}) "${f.phrase}" -> ${f.suggestion}`);
  }
  if (failOn === 'fail' && res.verdict === 'FAIL') process.exit(1);
  if (failOn === 'warn' && res.verdict !== 'PASS') process.exit(1);
  process.exit(0);
}

if (cmd === 'gate') {
  const targetDir = path.resolve(args[1] || '.');
  if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
    console.error('Error: target directory not found.');
    process.exit(2);
  }
  const targetVenue = getFlag(args, '--target', null);
  const blind = args.includes('--blind');
  const outMd = getFlag(args, '--out', null);
  const entries = fs.readdirSync(targetDir, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name);
  const texFile = entries.find((f) => /\.tex$/i.test(f)) || entries.find((f) => /\.md$/i.test(f) && f.toLowerCase() !== 'readme.md') || null;
  const csvFile = entries.find((f) => /\.csv$/i.test(f)) || null;
  const tools = Object.fromEntries(detectPreflightTools(workspaceDir).map((t) => [t.id, t]));
  const checks = [];

  if (texFile) {
    const texPath = path.join(targetDir, texFile);
    const findings = lintManuscript(readTextClean(texPath), { targetVenue, blind });
    const failCount = findings.filter((f) => f.severity === 'fail').length;
    checks.push({ id: 'lint-tex', file: texFile, status: failCount > 0 ? 'FAIL' : findings.length > 0 ? 'WARN' : 'PASS', exitCode: failCount > 0 ? 1 : 0, findings: findings.length, summary: `${failCount} fail, ${findings.length - failCount} warn` });

    if (/\.tex$/i.test(texFile)) {
      const arxivFindings = checkArxivBundle(targetDir);
      const aFail = arxivFindings.filter((f) => f.severity === 'fail').length;
      const aWarn = arxivFindings.filter((f) => f.severity === 'warn').length;
      checks.push({ id: 'arxiv-check', file: '.', status: aFail > 0 ? 'FAIL' : aWarn > 0 ? 'WARN' : 'PASS', exitCode: aFail > 0 ? 1 : 0, findings: arxivFindings.length, summary: `${aFail} fail, ${aWarn} warn` });
    }

    for (const spec of [
      { id: 'tableproof', sub: 'check', flag: '--fail-on' },
      { id: 'symbollint', sub: 'check', flag: '--fail-on' },
      { id: 'paperpack', sub: 'audit', flag: '--fail-on' },
    ]) {
      const t = tools[spec.id];
      if (!t || !t.availableLocally) continue;
      if (spec.id === 'symbollint' && !/\.tex$/i.test(texFile)) continue;
      try {
        execFileSync(process.execPath, [t.cli, spec.sub, texPath, spec.flag, 'fail'], { encoding: 'utf8', stdio: 'pipe' });
        checks.push({ id: spec.id, file: texFile, status: 'PASS', exitCode: 0, findings: 0, summary: 'exit 0' });
      } catch (err) {
        checks.push({ id: spec.id, file: texFile, status: 'FAIL', exitCode: err.status ?? 1, findings: 1, summary: String(err.stdout || err.message || 'failed').split(/\r?\n/)[0].slice(0, 90) });
      }
    }
  } else {
    checks.push({ id: 'lint-tex', file: null, status: 'SKIP', exitCode: 0, findings: 0, summary: 'No .tex or manuscript .md found' });
  }

  if (tools.reprogate?.availableLocally) {
    try {
      execFileSync(process.execPath, [tools.reprogate.cli, 'audit', targetDir, '--fail-on', 'fail'], { encoding: 'utf8', stdio: 'pipe' });
      checks.push({ id: 'reprogate', file: '.', status: 'PASS', exitCode: 0, findings: 0, summary: 'exit 0' });
    } catch (err) {
      checks.push({ id: 'reprogate', file: '.', status: 'FAIL', exitCode: err.status ?? 1, findings: 1, summary: String(err.stdout || err.message || 'failed').split(/\r?\n/)[0].slice(0, 90) });
    }
  }

  if (csvFile && tools.qartodlab?.availableLocally) {
    const csvPath = path.join(targetDir, csvFile);
    try {
      execFileSync(process.execPath, [tools.qartodlab.cli, 'check', csvPath, '--fail-on', 'fail'], { encoding: 'utf8', stdio: 'pipe' });
      checks.push({ id: 'qartodlab', file: csvFile, status: 'PASS', exitCode: 0, findings: 0, summary: 'exit 0' });
    } catch (err) {
      checks.push({ id: 'qartodlab', file: csvFile, status: 'FAIL', exitCode: err.status ?? 1, findings: 1, summary: String(err.stdout || err.message || 'failed').split(/\r?\n/)[0].slice(0, 90) });
    }
  }

  const anyFail = checks.some((c) => c.status === 'FAIL');
  const verdict = anyFail ? 'FAIL' : 'PASS';
  const mdLines = [
    `# ScholarOps Preflight Scorecard — ${verdict}`,
    '',
    `- **Target Dir:** ${path.basename(targetDir)}`,
    `- **Target Venue:** ${targetVenue || 'unspecified'} · **Double-Blind:** ${blind ? 'yes' : 'no'}`,
    '',
    '| Gate | File | Status | Summary |',
    '| --- | --- | --- | --- |',
    ...checks.map((c) => `| \`${c.id}\` | ${c.file || '—'} | **${c.status}** | ${c.summary.replace(/\|/g, '/')} |`),
    '',
  ];
  if (outMd) fs.writeFileSync(path.resolve(outMd), mdLines.join('\n'), 'utf8');

  if (format === 'json') console.log(JSON.stringify({ verdict, checks }, null, 2));
  else console.log(mdLines.join('\n'));
  process.exit(anyFail ? 1 : 0);
}

if (cmd === 'scan-projects') {
  const projects = scanWorkspaceProjects(workspaceDir);
  if (format === 'json') {
    console.log(JSON.stringify({ workspaceDir, count: projects.length, projects }, null, 2));
  } else {
    console.log(`Portfolio Radar: ${projects.length} repo(s) in ${workspaceDir}`);
    for (const p of projects.slice(0, 15)) {
      console.log(`  [${String(p.readiness).padStart(3)}%] ${p.name} -> ${p.recommendedTracks.join(', ')}`);
    }
  }
  process.exit(0);
}

if (cmd === 'init-paper') {
  const title = args[1];
  if (!title) {
    console.error('Error: missing paper title.');
    process.exit(2);
  }
  const venueId = getFlag(args, '--venue', null);
  const { venues } = loadVenues();
  const venue = venueId ? venues.find((v) => v.id === venueId) : null;
  const fallbackVenues = venue ? venue.similarIds : ['scientific-reports', 'plos-one', 'joss'];
  const tracker = {
    schemaVersion: '1.0.0',
    title,
    createdAt: new Date().toISOString(),
    primaryVenue: venue ? venue.id : 'TBD',
    fallbackVenues,
    stages: {
      A_venue_cfp: { status: venue ? 'in_progress' : 'pending', skill: 'venue-cfp-radar' },
      B_framing: { status: 'pending', skill: 'project-to-paper-mapper', tracksProposed: 0 },
      C_literature: { status: 'pending', skill: 'papers-skill / deep-research / sr-screener' },
      D_experiment_audit: { status: 'pending', skill: 'experiment-evidence-matrix', verdict: 'PENDING' },
      E_drafting: { status: 'pending', skill: 'academic-pipeline / academic-paper + verify-citations + humanizer', format: 'latex' },
      F_preflight_gate: { status: 'pending', skill: 'preflight-gate-runner', verdict: 'PENDING' },
      G_submission_ethics: { status: 'pending', skill: 'submission-ethics-kit' },
      H_review_rebuttal: { status: 'pending', skill: 'academic-paper-reviewer + rebuttalgrid' },
      I_camera_ready_stand: { status: 'pending', skill: 'conference-stand-and-poster-kit' },
    },
  };
  const outPath = getFlag(args, '--out', null);
  if (outPath) {
    fs.writeFileSync(path.resolve(outPath), JSON.stringify(tracker, null, 2), 'utf8');
    console.log(`Initialized paper tracker: ${path.resolve(outPath)}`);
  } else {
    console.log(JSON.stringify(tracker, null, 2));
  }
  process.exit(0);
}

console.error(`Unknown command: ${cmd}`);
process.exit(2);
