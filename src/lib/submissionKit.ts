import type { CreditAuthor, PaperProject, PosterAuditInput, PosterAuditResult, StageState } from '../types';

export const CREDIT_ROLES = [
  'Conceptualization',
  'Data curation',
  'Formal analysis',
  'Funding acquisition',
  'Investigation',
  'Methodology',
  'Project administration',
  'Resources',
  'Software',
  'Supervision',
  'Validation',
  'Visualization',
  'Writing – original draft',
  'Writing – review & editing',
];

export const DEFAULT_STAGES: StageState[] = [
  { code: 'A', title: 'Venue & CFP Radar', status: 'in_progress', primarySkill: 'venue-cfp-radar', notes: 'Lock 1 primary + 2-3 fallback venues.' },
  { code: 'B', title: 'Project → Paper Framing', status: 'pending', primarySkill: 'project-to-paper-mapper', notes: '2 orthodox + 1 wild track + "So What?" test.' },
  { code: 'C', title: 'Literature & PRISMA', status: 'pending', primarySkill: 'papers-skill / deep-research / sr-screener', notes: 'Verify DOIs, check retractions & anchor papers.' },
  { code: 'D', title: 'Experiment & Post-Hoc Audit', status: 'pending', primarySkill: 'experiment-evidence-matrix', notes: 'Mandatory gate: PASS / FIX-FIRST / DOCUMENT-LIMITATION.' },
  { code: 'E', title: 'Drafting, Citations & Tone', status: 'pending', primarySkill: 'academic-pipeline + academic-paper + humanizer', notes: 'LaTeX primary; verify-citations before preflight.' },
  { code: 'F', title: 'Deterministic Preflight Gate', status: 'pending', primarySkill: 'preflight-gate-runner', notes: 'Run 8/8 Zero-AI CLIs + lint-tex scorecard.' },
  { code: 'G', title: 'Submission & Ethics Kit', status: 'pending', primarySkill: 'submission-ethics-kit', notes: 'Blind scrub, CRediT, cover letter, COI & checklists.' },
  { code: 'H', title: 'Mock Review & Rebuttal', status: 'pending', primarySkill: 'academic-paper-reviewer + rebuttalgrid', notes: '5-seat panel + diff-to-comment response matrix.' },
  { code: 'I', title: 'Camera-Ready, Talk & Stand', status: 'pending', primarySkill: 'conference-stand-and-poster-kit', notes: '#BetterPoster, offline demo, QR & DOI launch.' },
];

export const DEFAULT_PAPERS: PaperProject[] = [
  {
    id: 'paper-climate',
    title: 'Deterministic WMO/QARTOD Screening for Monsoon Station Logs',
    primaryVenue: 'essd',
    fallbackVenues: ['gmd', 'scientific-reports', 'joss'],
    stages: DEFAULT_STAGES.map((s) => ({ ...s })),
  },
  {
    id: 'paper-oss',
    title: 'Zero-AI Browser Preflight Tools for Reproducible Research',
    primaryVenue: 'joss',
    fallbackVenues: ['softwarex', 'ieee-tse', 'usenix-atc'],
    stages: DEFAULT_STAGES.map((s) => (s.code === 'A' || s.code === 'B' ? { ...s, status: 'pass' as const } : { ...s })),
  },
];

export function generateCreditStatement(authors: CreditAuthor[]): string {
  const valid = authors.filter((a) => a.name.trim() && a.roles.length > 0);
  if (valid.length === 0) return 'No CRediT author roles selected yet.';
  return valid.map((a) => `**${a.name.trim()}**: ${a.roles.join(', ')}.`).join(' ');
}

export function generateCoverLetter(params: {
  title: string;
  venueName: string;
  correspondingAuthor: string;
  keyContribution: string;
  blind: boolean;
}): string {
  const authorLine = params.blind ? '[USER TO FILL: Author Name, Affiliation, ORCID]' : (params.correspondingAuthor || '[USER TO FILL: Author Name]');
  return `Dear Editor-in-Chief and Editorial Board of ${params.venueName},

We are pleased to submit our manuscript entitled "${params.title}" for consideration in ${params.venueName}.

${params.keyContribution.trim() || '[Summarize the unsolved gap, concrete methodological advance, and why your venue readers care in 2-3 sentences.]'}

We confirm that this work is original, has not been published elsewhere, and is not currently under concurrent consideration by any other journal or conference (dual-submission compliance). All co-authors have approved the final manuscript and declare [USER TO FILL: no conflicts of interest / specific COIs].

Code, deterministic verification logs, and supplementary artifacts are documented for reproducibility. Thank you for your time and consideration.

Sincerely,
${authorLine}
[USER TO FILL: Email / Institution]`;
}

export function generateDisclosureBundle(params: {
  venueName: string;
  checklist: 'PRISMA' | 'CONSORT' | 'STROBE' | 'NeurIPS-ICML' | 'ACM-Artifact';
  usesAiAssistance: boolean;
}): string {
  const aiLine = params.usesAiAssistance
    ? 'AI Disclosure: Generative AI tools were used solely for editing/tooling assistance as documented in the process record. All experimental runs, statistical outputs, citations, and final claims were independently verified by the authors.'
    : 'AI Disclosure: No generative AI tools were used to generate results, citations, or manuscript claims.';
  return `## Ethics, Transparency & Checklist Bundle — ${params.venueName}

- **Dual Submission:** Confirmed — not under review elsewhere.
- **IRB / Human Subjects:** [USER TO FILL: Not applicable / Approval ID]
- **Conflicts of Interest:** [USER TO FILL: None declared / list financial & collaborator COIs]
- **Data & Code Availability:** [USER TO FILL: Repository / Zenodo DOI / License]
- **Mandatory Reporting Checklist Attached:** \`${params.checklist}\`
- **${aiLine}**`;
}

export function evaluateBetterPoster(input: PosterAuditInput): PosterAuditResult {
  const checks = [
    {
      label: 'Word count ≤ 800 (#BetterPoster)',
      ok: input.wordCount > 0 && input.wordCount <= 800,
      tip: 'Cut dense text walls; aim for 300–650 words plus large figures.',
    },
    {
      label: 'Title font ≥ 72 pt (10-feet rule)',
      ok: input.titlePt >= 72,
      tip: 'Increase main headline/takeaway title to ≥ 72 pt.',
    },
    {
      label: 'Body font ≥ 24 pt',
      ok: input.bodyPt >= 24,
      tip: 'Keep all body bullets ≥ 24 pt so readers stay comfortable from 1–2m.',
    },
    {
      label: 'No copy-pasted abstract block',
      ok: !input.hasAbstractWall,
      tip: 'Remove the abstract paragraph — replace with a 1-sentence take-home banner.',
    },
    {
      label: 'Numbered 1-2-3 reading flow',
      ok: input.hasNumberedFlow,
      tip: 'Add clear visual section numbers so visitors follow effortlessly.',
    },
    {
      label: 'QR code to paper/artifact',
      ok: input.hasQrCode,
      tip: 'Add a high-contrast QR code linking preprint, PWA demo, and contact info.',
    },
    {
      label: 'Offline demo backup (no Wi-Fi reliance)',
      ok: input.hasOfflineDemo,
      tip: 'Bundle local build + pre-recorded video backup before traveling.',
    },
    {
      label: 'Power strip, adapters & matte typo stickers',
      ok: input.hasPowerPlan,
      tip: 'Pack universal power strip, pins/Velcro, and matte sticker patches.',
    },
  ];
  const passed = checks.filter((c) => c.ok).length;
  const score = Math.round((passed / checks.length) * 100);
  const verdict = score >= 85 ? 'PASS' : score >= 60 ? 'WARN' : 'FAIL';
  return { score, verdict, checks };
}
