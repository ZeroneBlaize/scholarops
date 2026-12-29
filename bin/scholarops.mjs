#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readJsonClean(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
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
  const specs = [
    { id: 'figpreflight', cli: path.join(workspaceDir, 'figpreflight', 'cli', 'figpreflight.py'), cmd: 'python figpreflight/cli/figpreflight.py <fig.pdf>', url: 'https://zeroneblaize.github.io/figpreflight/' },
    { id: 'tableproof', cli: path.join(workspaceDir, 'tableproof', 'bin', 'tableproof.mjs'), cmd: 'node tableproof/bin/tableproof.mjs audit paper.tex', url: 'https://zeroneblaize.github.io/tableproof/' },
    { id: 'symbollint', cli: path.join(workspaceDir, 'symbollint', 'bin', 'symbollint.mjs'), cmd: 'node symbollint/bin/symbollint.mjs audit paper.tex', url: 'https://zeroneblaize.github.io/symbollint/' },
    { id: 'reprogate', cli: path.join(workspaceDir, 'reprogate', 'bin', 'reprogate.mjs'), cmd: 'node reprogate/bin/reprogate.mjs check .', url: 'https://zeroneblaize.github.io/reprogate/' },
    { id: 'rebuttalgrid', cli: path.join(workspaceDir, 'rebuttalgrid', 'bin', 'rebuttalgrid.mjs'), cmd: 'node rebuttalgrid/bin/rebuttalgrid.mjs audit reviews.json', url: 'https://zeroneblaize.github.io/rebuttalgrid/' },
    { id: 'paperpack', cli: path.join(workspaceDir, 'paperpack', 'bin', 'paperpack.mjs'), cmd: 'node paperpack/bin/paperpack.mjs check paper.tex', url: 'https://zeroneblaize.github.io/paperpack/' },
    { id: 'qartodlab', cli: path.join(workspaceDir, 'qartodlab', 'bin', 'qartodlab.mjs'), cmd: 'node qartodlab/bin/qartodlab.mjs check sensor.csv --fail-on fail', url: 'https://zeroneblaize.github.io/qartodlab/' },
  ];
  return specs.map((s) => ({
    ...s,
    availableLocally: fs.existsSync(s.cli),
  }));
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
    '  scholarops cfp [--domain cs|climate|hardware|interdisciplinary|all] [--similar <venue-id>] [--window-days 90] [--ics <out.ics>] [--format text|json]',
    '  scholarops preflight [--workspace <dir>] [--format text|json]',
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
  const { venues } = loadVenues();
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
    console.log(JSON.stringify({ count: selected.length, domain, similarTo: similarId, windowDays, venues: selected }, null, 2));
  } else {
    console.log(`ScholarOps CFP Radar: ${selected.length} venue(s)${similarId ? ` similar to "${similarId}"` : ` (domain: ${domain})`}`);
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
