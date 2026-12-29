import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'scholarops.mjs');

const EXPECTED_SKILLS = [
  'venue-cfp-radar',
  'project-to-paper-mapper',
  'experiment-evidence-matrix',
  'preflight-gate-runner',
  'submission-ethics-kit',
  'conference-stand-and-poster-kit',
  'scholarops-router',
];

function runCli(args) {
  return execFileSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
}

test('all 7 ScholarOps SKILL.md files exist with valid frontmatter and zero host paths', () => {
  for (const name of EXPECTED_SKILLS) {
    const p = path.join(ROOT, 'skills', name, 'SKILL.md');
    assert.ok(fs.existsSync(p), `Missing skill file: ${name}`);
    const content = fs.readFileSync(p, 'utf8');
    assert.match(content, new RegExp(`^---\\s*\\nname:\\s*${name}\\b`), `Bad name frontmatter in ${name}`);
    assert.match(content, /\ndescription:\s*"/, `Missing description frontmatter in ${name}`);
    assert.match(content, /Instruction-Data Boundary/i, `Missing Instruction-Data Boundary in ${name}`);
    assert.doesNotMatch(content, /C:\\Users\\|\/Users\/|\/home\//, `Host path leak in ${name}`);
  }
});

test('skills-manifest.json has 23 upstream + 2 workspace + 7 scholarops + 7 zero-ai entries with non-redistribution guard', () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'registry', 'skills-manifest.json'), 'utf8'));
  const byTier = (t) => m.entries.filter((e) => e.tier === t);
  assert.ok(byTier('upstream').length >= 23);
  assert.equal(byTier('workspace').length, 2);
  assert.equal(byTier('scholarops').length, 7);
  assert.ok(byTier('zero-ai-tool').length >= 7);
  for (const e of [...byTier('upstream'), ...byTier('workspace'), ...byTier('zero-ai-tool')]) {
    assert.equal(e.redistribute, false, `redistribute must be false for ${e.id}`);
  }
  for (const e of byTier('scholarops')) {
    assert.equal(e.redistribute, true, `redistribute must be true for ${e.id}`);
  }
});

test('skills-manifest.json expanded to 46 verified entries with skillspector and tamperlint', () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'registry', 'skills-manifest.json'), 'utf8'));
  const byTier = (t) => m.entries.filter((e) => e.tier === t);
  assert.equal(byTier('upstream').length, 29);
  assert.equal(byTier('workspace').length, 2);
  assert.equal(byTier('scholarops').length, 7);
  assert.equal(byTier('zero-ai-tool').length, 8);
  assert.equal(m.entries.length, 46);
  for (const id of ['statsmodels', 'matplotlib', 'plotly', 'hugging-face-datasets', 'feynman-technique', 'skillspector', 'tamperlint']) {
    assert.ok(m.entries.some((e) => e.id === id), `Missing manifest entry ${id}`);
  }
});

test('CREDITS.md documents all upstream authors and license boundaries', () => {
  const credits = fs.readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8');
  for (const token of ['Orchestra Research', 'xwmxcz', 'Hugging Face', 'Sketchjar', 'K-Dense', 'academic-pptx', 'figpreflight', 'qartodlab', 'skillspector', 'tamperlint', 'guicortei']) {
    assert.ok(credits.includes(token), `CREDITS.md missing ${token}`);
  }
});

test('venues-starter.json covers all 4 domains with live CFP verification reminders', () => {
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'registry', 'venues-starter.json'), 'utf8'));
  assert.ok(v.venues.length >= 25);
  for (const dom of ['cs', 'climate', 'hardware', 'interdisciplinary']) {
    assert.ok(v.venues.some((x) => x.domain === dom), `Missing domain ${dom}`);
  }
  for (const item of v.venues) {
    assert.match(item.cfpNote, /Verify exact current-year AoE/i);
  }
});

test('CLI --help exits cleanly and lists core commands', () => {
  const out = runCli(['--help']);
  assert.match(out, /scholarops skills status/);
  assert.match(out, /scholarops cfp/);
  assert.match(out, /scholarops preflight/);
  assert.match(out, /scholarops lint-tex/);
  assert.match(out, /scholarops scan-projects/);
  assert.match(out, /scholarops init-paper/);
});

test('CLI skills status --format json returns all 39 entries', () => {
  const out = JSON.parse(runCli(['skills', 'status', '--format', 'json']));
  assert.equal(out.total, 46);
  assert.ok(Array.isArray(out.items));
});

test('CLI skills check-updates lists real upstream GitHub URLs', () => {
  const out = runCli(['skills', 'check-updates']);
  assert.match(out, /github\.com\/xwmxcz\/papers-skill/);
  assert.match(out, /github\.com\/huggingface\/skills/);
  assert.match(out, /github\.com\/Sketchjar\/stipple-agent-skills/);
  assert.match(out, /github\.com\/ngtiendong\/Academic-Research-Agent-Skill/);
  assert.match(out, /github\.com\/guicortei\/feynman-technique/);
});

test('CLI skills backup writes SHA-256 manifest JSON without copying third-party content', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-bk-'));
  try {
    const out = runCli(['skills', 'backup', '--out', tmp]);
    assert.match(out, /Backup manifest written:/);
    const files = fs.readdirSync(tmp);
    assert.equal(files.length, 1);
    const data = JSON.parse(fs.readFileSync(path.join(tmp, files[0]), 'utf8'));
    assert.equal(data.count, 46);
    assert.ok(data.snapshot.some((s) => s.id === 'scholarops-router' && s.sha256 && s.sha256.length === 64));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI cfp filters by domain cleanly', () => {
  const res = JSON.parse(runCli(['cfp', '--domain', 'climate', '--format', 'json']));
  assert.ok(res.count >= 5);
  assert.ok(res.venues.every((v) => v.domain === 'climate'));
});

test('CLI cfp --similar neurips ranks sibling workshops and conferences', () => {
  const res = JSON.parse(runCli(['cfp', '--similar', 'neurips', '--window-days', '150', '--format', 'json']));
  assert.ok(res.count >= 3);
  const topIds = res.venues.slice(0, 4).map((v) => v.id);
  assert.ok(topIds.includes('icml') || topIds.includes('iclr') || topIds.includes('neurips-workshops'));
});

test('CLI cfp --ics exports valid RFC-5545 calendar file', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-ics-'));
  const icsPath = path.join(tmp, 'cfp.ics');
  try {
    runCli(['cfp', '--domain', 'cs', '--ics', icsPath]);
    const txt = fs.readFileSync(icsPath, 'utf8');
    assert.match(txt, /^BEGIN:VCALENDAR/);
    assert.match(txt, /BEGIN:VEVENT/);
    assert.match(txt, /END:VCALENDAR\r?\n$/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI cfp --import parses community ccf-deadlines / ai-deadlines YAML feeds', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-yml-'));
  const ymlPath = path.join(tmp, 'sample.yml');
  fs.writeFileSync(ymlPath, [
    '- title: KDD',
    '  description: ACM SIGKDD Conference on Knowledge Discovery',
    '  sub: DM',
    '  ccf: A',
    '  deadline: "2026-02-10 23:59:59"',
    '  link: https://kdd.org',
  ].join('\n'));
  try {
    const res = JSON.parse(runCli(['cfp', '--import', ymlPath, '--format', 'json']));
    assert.equal(res.importedCount, 1);
    assert.ok(res.venues.some((v) => v.id === 'kdd' && v.typicalDeadlineMonth === 2));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI preflight --format json reports all 7 Zero-AI tool checks', () => {
  const res = JSON.parse(runCli(['preflight', '--format', 'json']));
  assert.equal(res.total, 8);
  assert.ok(res.tools.some((t) => t.id === 'figpreflight'));
  assert.ok(res.tools.some((t) => t.id === 'tamperlint'));
  if (!process.env.CI) {
    assert.equal(res.available, 8);
    assert.ok(res.tools.some((t) => t.id === 'figpreflight' && t.availableLocally));
    assert.ok(res.tools.some((t) => t.id === 'tamperlint' && t.availableLocally));
  }
});

test('CLI lint-tex catches TODO, spacing tampering, rival venue leak, and blind leak', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-tex-'));
  const badTex = path.join(tmp, 'bad.tex');
  const cleanTex = path.join(tmp, 'clean.tex');
  fs.writeFileSync(badTex, [
    '\\documentclass{article}',
    '\\author{Real Author Name}',
    '\\begin{document}',
    '\\vspace{-10pt}',
    'Submitted to NeurIPS with TODO: finish ablation.',
    'Code at https://github.com/example/myrepo',
    '\\end{document}',
  ].join('\n'));
  fs.writeFileSync(cleanTex, [
    '\\documentclass{article}',
    '\\author{Anonymous Authors}',
    '\\begin{document}',
    '\\begin{abstract}Clean summary.\\end{abstract}',
    '\\section{Limitations}We note scope limits.',
    '\\end{document}',
  ].join('\n'));
  try {
    const bad = JSON.parse(runCli(['lint-tex', badTex, '--target', 'icml', '--blind', '--format', 'json', '--fail-on', 'none']));
    const ids = bad.findings.map((f) => f.ruleId);
    assert.ok(ids.includes('DESK-TODO-001'));
    assert.ok(ids.includes('DESK-SPACE-001'));
    assert.ok(ids.includes('DESK-VENUE-001'));
    assert.ok(ids.includes('DESK-BLIND-001'));

    const clean = JSON.parse(runCli(['lint-tex', cleanTex, '--target', 'icml', '--blind', '--format', 'json', '--fail-on', 'fail']));
    assert.equal(clean.verdict, 'PASS');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI scan-projects scores sibling workspace repositories', () => {
  const res = JSON.parse(runCli(['scan-projects', '--format', 'json']));
  assert.ok(Array.isArray(res.projects));
  if (!process.env.CI) {
    assert.ok(res.count >= 5);
    assert.ok(res.projects.some((p) => p.name === 'qartodlab' && p.readiness >= 80));
  }
});

test('CLI init-paper creates full A-to-I lifecycle JSON with fallback venues', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-init-'));
  const outPath = path.join(tmp, 'paper.json');
  try {
    runCli(['init-paper', 'Monsoon ISO Diagnostics', '--venue', 'agu-fall', '--out', outPath]);
    const data = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    assert.equal(data.primaryVenue, 'agu-fall');
    assert.ok(data.fallbackVenues.includes('egu-ga'));
    assert.ok(data.stages.D_experiment_audit);
    assert.ok(data.stages.I_camera_ready_stand);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI cfp --import parses nested ccfddl/ccf-deadlines YAML cleanly without splitting on confs/timeline', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-ccf-'));
  const ymlPath = path.join(tmp, 'ccf-nested.yml');
  fs.writeFileSync(ymlPath, [
    '- title: NeurIPS-Test',
    '  description: Test Neural Systems Venue',
    '  sub: AI',
    '  rank:',
    '    ccf: A',
    '    core: A*',
    '  confs:',
    '    - year: 2026',
    '      link: https://neurips.cc',
    '      timeline:',
    '        - deadline: "2026-05-15 23:59:59"',
  ].join('\n'));
  try {
    const res = JSON.parse(runCli(['cfp', '--import', ymlPath, '--format', 'json']));
    assert.equal(res.importedCount, 1);
    const v = res.venues.find((x) => x.id === 'neurips-test');
    assert.ok(v);
    assert.equal(v.typicalDeadlineMonth, 5);
    assert.match(v.tier, /A\*/);
    assert.match(v.cfpNote, /neurips\.cc/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI preflight uses exact verified sibling CLI subcommands', () => {
  const res = JSON.parse(runCli(['preflight', '--format', 'json']));
  const byId = Object.fromEntries(res.tools.map((t) => [t.id, t.cmd]));
  assert.match(byId.figpreflight, /check <fig\.pdf>/);
  assert.match(byId.tableproof, /check <paper\.tex>/);
  assert.match(byId.symbollint, /check <paper\.tex>/);
  assert.match(byId.reprogate, /audit <dir>/);
  assert.match(byId.rebuttalgrid, /audit <v1> <v2> <matrix\.json>/);
  assert.match(byId.paperpack, /audit <paper\.tex>/);
  assert.match(byId.qartodlab, /check <sensor\.csv>/);
});

test('CLI lint-tex catches DESK-FIGREF-001, DESK-AI-TELL-001, and DESK-WORD-001', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-lint2-'));
  const texPath = path.join(tmp, 'draft.tex');
  const longAbstract = Array.from({ length: 320 }, () => 'word').join(' ');
  fs.writeFileSync(texPath, [
    '\\documentclass{article}',
    '\\begin{document}',
    `\\begin{abstract}${longAbstract}\\end{abstract}`,
    'We delve into a tapestry of methods. See Fig.~\\ref{fig:missing}.',
    '\\label{fig:unused}',
    '\\section{Limitations}Scope noted.',
    '\\end{document}',
  ].join('\n'));
  try {
    const res = JSON.parse(runCli(['lint-tex', texPath, '--format', 'json', '--fail-on', 'none']));
    const ids = res.findings.map((f) => f.ruleId);
    assert.ok(ids.includes('DESK-WORD-001'));
    assert.ok(ids.includes('DESK-FIGREF-001'));
    assert.ok(ids.includes('DESK-AI-TELL-001'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI gate runs unified scorecard end-to-end on a paper directory', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-gate-'));
  const texPath = path.join(tmp, 'paper.tex');
  const mdPath = path.join(tmp, 'scorecard.md');
  fs.writeFileSync(texPath, [
    '\\documentclass{article}',
    '\\author{Anonymous Authors}',
    '\\begin{document}',
    '\\begin{abstract}Short clean abstract.\\end{abstract}',
    '\\section{Limitations}Scope noted.',
    '\\end{document}',
  ].join('\n'));
  try {
    const out = execFileSync(process.execPath, [CLI, 'gate', tmp, '--blind', '--out', mdPath, '--format', 'json'], { encoding: 'utf8' });
    const parsed = JSON.parse(out);
    assert.ok(Array.isArray(parsed.checks));
    assert.ok(parsed.checks.some((c) => c.id === 'lint-tex'));
    assert.ok(fs.existsSync(mdPath));
    assert.match(fs.readFileSync(mdPath, 'utf8'), /# ScholarOps Preflight Scorecard/);
  } catch (err) {
    // Even if sibling reprogate flags missing README/LICENSE in temp dir, scorecard must still be emitted cleanly
    const parsed = JSON.parse(err.stdout);
    assert.ok(Array.isArray(parsed.checks));
    assert.ok(parsed.checks.some((c) => c.id === 'lint-tex' && c.status === 'PASS'));
    assert.ok(fs.existsSync(mdPath));
    assert.match(fs.readFileSync(mdPath, 'utf8'), /# ScholarOps Preflight Scorecard/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI vet-venue scores safe vs predatory venues deterministically', () => {
  const safe = JSON.parse(runCli(['vet-venue', '--days', '45', '--format', 'json']));
  assert.equal(safe.verdict, 'SAFE');
  assert.equal(safe.score, 0);

  const avoid = JSON.parse(runCli(['vet-venue', '--cold-invite', '--days', '7', '--fake-metric', '--withdrawal-fee', '--apc', '1900', '--format', 'json']));
  assert.equal(avoid.verdict, 'AVOID');
  assert.ok(avoid.flags.some((f) => f.id === 'PRED-WITHDRAW-001'));
  assert.ok(avoid.flags.some((f) => f.id === 'PRED-SPEED-001'));
});

test('CLI arxiv-check detects junk files, missing bbl, and absolute paths', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-arxiv-'));
  fs.writeFileSync(path.join(tmp, 'paper.aux'), 'junk');
  fs.writeFileSync(path.join(tmp, 'refs.bib'), '@article{a, year={2026}}');
  fs.writeFileSync(path.join(tmp, 'main.tex'), [
    '\\documentclass{article}',
    '\\usepackage[colorlinks=true]{hyperref}',
    '\\begin{document}',
    '\\includegraphics{/abs/fig.pdf}',
    '\\end{document}',
  ].join('\n'));
  try {
    const out = runCli(['arxiv-check', tmp, '--format', 'json', '--fail-on', 'none']);
    const parsed = JSON.parse(out);
    const ids = parsed.findings.map((f) => f.ruleId);
    assert.ok(ids.includes('ARXIV-JUNK-001'));
    assert.ok(ids.includes('ARXIV-BBL-001'));
    assert.ok(ids.includes('DESK-PATH-001'));
    assert.ok(ids.includes('DESK-HYPERREF-001'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI lint-rebuttal catches defensive phrasing and passes diplomatic response', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-reb-'));
  const badPath = path.join(tmp, 'bad.md');
  const goodPath = path.join(tmp, 'good.md');
  fs.writeFileSync(badPath, 'As we already stated, the reviewer misunderstood our method and it is obviously trivial.');
  fs.writeFileSync(goodPath, 'Summary of Major Changes\nThank you for catching this. Revised Section 2 (page 3, lines 10-18) to clarify bounds.');
  try {
    const bad = JSON.parse(runCli(['lint-rebuttal', badPath, '--format', 'json', '--fail-on', 'none']));
    assert.equal(bad.verdict, 'FAIL');
    assert.ok(bad.findings.length >= 2);

    const good = JSON.parse(runCli(['lint-rebuttal', goodPath, '--format', 'json', '--fail-on', 'fail']));
    assert.equal(good.verdict, 'PASS');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI lint-tex catches DESK-PATH-001 and DESK-SHORTURL-001', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scholarops-v11-'));
  const texPath = path.join(tmp, 'draft.tex');
  fs.writeFileSync(texPath, [
    '\\documentclass{article}',
    '\\begin{document}',
    '\\begin{abstract}Short summary.\\end{abstract}',
    '\\includegraphics{/abs/plot.pdf}',
    'Link: https://tinyurl.com/blind-demo',
    '\\section{Limitations}Scope noted.',
    '\\end{document}',
  ].join('\n'));
  try {
    const res = JSON.parse(runCli(['lint-tex', texPath, '--blind', '--format', 'json', '--fail-on', 'none']));
    const ids = res.findings.map((f) => f.ruleId);
    assert.ok(ids.includes('DESK-PATH-001'));
    assert.ok(ids.includes('DESK-SHORTURL-001'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
