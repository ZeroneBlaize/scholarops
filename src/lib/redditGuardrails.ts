import type {
  EditorialLetterKind,
  PredatoryCheckInput,
  PredatoryCheckResult,
  RebuttalAuditResult,
  RebuttalToneFinding,
  TravelGrantState,
} from '../types';

export const SAMPLE_FLAWED_REBUTTAL = `Response to Reviewers

Reviewer 1 Comment 1: The paper should clarify why the baseline threshold was chosen.
Response: As we already stated in Section 2, the threshold is standard. The reviewer misunderstood our setup, and this is obviously trivial to reproduce.`;

export const SAMPLE_CLEAN_REBUTTAL = `Summary of Major Changes
We thank the Editor and Reviewers for constructive feedback. We clarified threshold selection in Section 2, added Table 3 comparing baseline bounds, and expanded Limitations.

Reviewer 1 Comment 1: Clarify why the baseline threshold was chosen.
Response: Thank you for pointing out this ambiguity. We have revised Section 2 (page 3, lines 84-92) to state the physical range bound explicitly and added Table 3 for side-by-side comparison.
Revised text: "We adopt the WMO gross-range threshold because sensor clipping beyond this bound indicates hardware saturation."`;

export const REBUTTAL_TEMPLATES = {
  concede: `**Reviewer [N], Comment [M]:** [Paste exact reviewer comment]
**Response:** Thank you for catching this. We agree and have revised Section [X] (page [P], lines [L1-L2]) as follows:
> "[Quote exact revised sentence(s) from the marked-up manuscript]"`,
  defer: `**Reviewer [N], Comment [M]:** [Paste out-of-scope / multi-month new experiment request]
**Response:** Thank you for this thoughtful suggestion. Conducting a full [dataset/hardware/cohort] study would require [specific time/resource scope] beyond the scope of the current contribution. To ensure transparency for readers, we have explicitly noted this boundary as a future-work direction in Section [Limitations] (page [P], lines [L1-L2]):
> "[Quote exact limitation statement]"`,
  pushback: `**Reviewer [N], Comment [M]:** [Paste comment resting on a verifiable factual mismatch]
**Response:** Thank you for raising this important question. We respectfully clarify that [specific evidence/metric] reported in Table [T] (page [P], lines [L1-L2]) directly addresses this setting by [concise quantitative fact and citation]. To make this easier for readers to locate, we added a direct pointer in Section [X]:
> "[Quote clarifying sentence added to manuscript]"`,
} as const;

export const GREEN_OA_POLICY_MATRIX = [
  {
    version: 'Preprint (Submitted / Unrefereed)',
    typicalRule: 'Usually allowed before submission; verify venue double-blind preprint ban.',
    where: 'arXiv, bioRxiv, EarthArXiv, OSF Preprints',
    caution: 'Do NOT link author-named preprints inside a double-blind manuscript.',
  },
  {
    version: 'Accepted Manuscript (AAM / Green OA)',
    typicalRule: 'Post-peer-review author PDF without publisher typesetting. Often 0–24 month embargo.',
    where: 'Institutional repo, arXiv (v2+), Zenodo',
    caution: 'Check Sherpa Romeo / Open Policy Finder for embargo length and thesis embargo traps.',
  },
  {
    version: 'Version of Record (Publisher PDF)',
    typicalRule: 'Allowed ONLY for CC-BY / Open Access articles; restricted for subscription journals.',
    where: 'Journal site (or repo if Gold/Diamond OA)',
    caution: 'Never upload a paywalled publisher PDF to a public repo or personal website.',
  },
] as const;

export const CAMERA_READY_GUARDRAIL = {
  safe: [
    'De-anonymize author names, affiliations, ORCID iDs, and funding acknowledgments.',
    'Fix typos, broken references, grammar, and figure readability/colorblind contrast.',
    'Add requested clarifications or minor appendix analyses explicitly promised in the rebuttal.',
    'Link versioned GitHub release archived to a permanent Zenodo DOI (prevents dead links).',
  ],
  forbiddenWithoutChair: [
    'Swapping in new unreviewed headline claims or replacing core conclusions post-acceptance.',
    'Adding major new experiments or changing datasets without Program Chair / Editor approval.',
    'Changing author list or authorship order without written approval from all authors and chairs.',
    'Using modified LaTeX margins, negative \\vspace, or altering the official camera-ready template.',
  ],
} as const;

export function evaluatePredatoryRisk(input: PredatoryCheckInput): PredatoryCheckResult {
  const flags: PredatoryCheckResult['flags'] = [];
  let score = 0;

  if (input.hasWithdrawalFee) {
    score += 35;
    flags.push({
      id: 'PRED-WITHDRAW-001',
      severity: 'fail',
      message: 'Withdrawal/retraction fee clause detected — major predatory trap.',
    });
  }
  if (input.promisedDays > 0 && input.promisedDays < 14) {
    score += 30;
    flags.push({
      id: 'PRED-SPEED-001',
      severity: 'fail',
      message: `Sub-14-day review/acceptance turnaround (${input.promisedDays}d) is incompatible with genuine peer review.`,
    });
  }
  if (input.usesFakeMetric) {
    score += 25;
    flags.push({
      id: 'PRED-METRIC-001',
      severity: 'fail',
      message: 'Non-standard metric (Global/Universal IF, ICV) instead of Clarivate JCR / Scopus CiteScore.',
    });
  }
  if (input.coldInviteEmail) {
    score += 25;
    flags.push({
      id: 'PRED-INVITE-001',
      severity: 'warn',
      message: 'Unsolicited cold-call invitation email — verify journal independently.',
    });
  }
  if (!input.verifiedIndexing) {
    score += 20;
    flags.push({
      id: 'PRED-INDEX-001',
      severity: 'warn',
      message: 'Active DOAJ / COPE / Scopus / WoS indexing not yet verified (journals can be delisted).',
    });
  }
  if (input.apcUsd > 0 && !input.waiverAvailable) {
    score += 15;
    flags.push({
      id: 'PRED-APC-001',
      severity: 'warn',
      message: `Mandatory OA APC ($${input.apcUsd}) with no confirmed institutional/fee waiver — check Hybrid vs Diamond OA alternatives.`,
    });
  }
  if (input.scopeMismatch) {
    score += 15;
    flags.push({
      id: 'PRED-SCOPE-001',
      severity: 'warn',
      message: 'Overly broad or off-topic journal scope.',
    });
  }

  const clamped = Math.min(100, score);
  const hasFail = flags.some((f) => f.severity === 'fail');
  const verdict: PredatoryCheckResult['verdict'] =
    clamped >= 50 || hasFail ? 'AVOID' : clamped >= 20 ? 'VERIFY' : 'SAFE';

  return {
    score: clamped,
    verdict,
    flags,
    checklist: [
      'Confirm active listing directly on DOAJ (doaj.org) — never trust a journal badge image.',
      'Confirm COPE membership directly on publicationethics.org.',
      'Verify active Scopus / Clarivate JCR indexing (check recent delisting notices).',
      'Check Sherpa Romeo / Open Policy Finder for Green-OA embargo and license rules.',
      'Transfer-desk reminder: a sister-journal transfer offer is NOT a binding active submission until you click accept.',
    ],
  };
}

const DEFENSIVE_PATTERNS: { re: RegExp; phrase: string; suggestion: string; severity: 'fail' | 'warn' }[] = [
  {
    re: /\b(reviewer misunderstood|misunderstood our|failed to read|missed the fact)\b/i,
    phrase: 'blaming reviewer comprehension',
    suggestion: 'Thank you for pointing out this ambiguity; we have clarified the wording on page X, lines Y–Z.',
    severity: 'fail',
  },
  {
    re: /\b(as we already stated|as already stated|we already explained)\b/i,
    phrase: 'as we already stated',
    suggestion: 'We apologize for the lack of clarity and have now highlighted this explicitly in Section X.',
    severity: 'warn',
  },
  {
    re: /\b(obviously|clearly stated|trivial|simply)\b/i,
    phrase: 'dismissive adverb (obviously/clearly stated/trivial/simply)',
    suggestion: 'Remove dismissive adverbs and cite the concrete evidence or updated equation/table.',
    severity: 'warn',
  },
];

export function lintRebuttalTone(text: string): RebuttalAuditResult {
  const findings: RebuttalToneFinding[] = [];
  const lines = text.split(/\r?\n/);

  lines.forEach((line, idx) => {
    for (const pat of DEFENSIVE_PATTERNS) {
      const m = line.match(pat.re);
      if (m) {
        findings.push({
          phrase: m[0],
          suggestion: pat.suggestion,
          line: idx + 1,
          severity: pat.severity,
        });
      }
    }
  });

  const isSubstantive = text.trim().length > 80;
  const hasSummaryBlock = /summary of (major )?changes|executive summary|overview of revisions/i.test(text);
  const hasLineRefs = /\b(page|p\.|line|lines|L\d+|section|sec\.|table|fig)/i.test(text);

  let score = 100;
  for (const f of findings) {
    score -= f.severity === 'fail' ? 20 : 12;
  }
  if (isSubstantive && !hasSummaryBlock) score -= 10;
  if (isSubstantive && !hasLineRefs) score -= 10;
  score = Math.max(0, score);

  const hasFail = findings.some((f) => f.severity === 'fail');
  const verdict: RebuttalAuditResult['verdict'] =
    hasFail || score < 60 ? 'FAIL' : score < 90 ? 'WARN' : 'PASS';

  return { score, verdict, findings, hasSummaryBlock, hasLineRefs };
}

export function generateEditorialLetter(
  kind: EditorialLetterKind,
  params: {
    manuscriptId: string;
    title: string;
    venueName: string;
    monthsWaiting: number;
    correspondingAuthor: string;
  },
): string {
  const id = params.manuscriptId.trim() || '[MS-ID]';
  const title = params.title.trim() || '[Manuscript Title]';
  const venue = params.venueName.trim() || '[Journal / Venue Name]';
  const author = params.correspondingAuthor.trim() || '[Corresponding Author]';
  const months = Math.max(1, params.monthsWaiting || 1);

  if (kind === 'status-inquiry') {
    return `Subject: Status Inquiry — Manuscript ${id} ("${title}")

Dear Editor and Editorial Office of ${venue},

I hope this message finds you well. We are writing to politely inquire about the current review status of our manuscript ${id}, entitled "${title}", which has been in review for approximately ${months} month(s).

We understand that securing peer reviewers takes time and greatly appreciate your editorial efforts. Whenever convenient, could you share a brief update on the expected timeline?

Thank you very much for your time and assistance.

Sincerely,
${author}`;
  }

  if (kind === 'soft-deadline') {
    return `Subject: Timeline Update Request — Manuscript ${id} ("${title}")

Dear Handling Editor of ${venue},

Thank you for managing the review of manuscript ${id}, entitled "${title}". Because it has now been ${months} month(s) since our last status update, we would greatly appreciate knowing whether a decision or reviewer reports are expected soon.

If securing reviews will require significantly longer, please let us know so we can plan accordingly—including whether withdrawing to meet project/graduation timelines is advisable.

We remain grateful for your time and look forward to hearing from you.

Sincerely,
${author}`;
  }

  if (kind === 'formal-withdrawal') {
    return `[GOLDEN RULE: Do NOT submit to another venue until you receive written withdrawal confirmation!]

Subject: Formal Withdrawal Request — Manuscript ${id} ("${title}")

Dear Editor-in-Chief and Editorial Office of ${venue},

We are writing to formally withdraw manuscript ${id}, entitled "${title}", from further consideration at ${venue}. We sincerely thank you and the reviewers for your time and consideration.

Could you please reply to confirm in writing that manuscript ${id} has been formally withdrawn from the editorial system?

Sincerely,
${author}`;
  }

  return `Subject: Declining / Canceling Transfer Offer — Manuscript ${id} ("${title}")

Dear Editorial Office of ${venue},

Thank you for the editorial decision and for offering a transfer option for manuscript ${id}, entitled "${title}". After discussing with all co-authors, we have decided to decline the transfer (or cancel an accidental transfer request) and pursue a different venue better aligned with our target readership.

Please confirm that the manuscript is not active in the transfer system. Thank you for your time and assistance.

Sincerely,
${author}`;
}

export function evaluateTravelGrantStack(state: TravelGrantState): {
  readyCount: number;
  total: number;
  score: number;
  verdict: 'PASS' | 'WARN' | 'FAIL';
  tips: string[];
} {
  const entries = [
    { ok: state.checkedEarlyDeadline, tip: 'Check travel-grant deadlines NOW — many close 2–4 months before acceptance.' },
    { ok: state.piLabGrant, tip: 'Ask PI/advisor first about lab grant travel lines or registration waivers.' },
    { ok: state.deptGradAward, tip: 'Apply to department / graduate school student travel awards.' },
    { ok: state.societyTravelGrant, tip: 'Submit for society or conference student travel grants (IEEE, ACM, AGU, NeurIPS).' },
    { ok: state.diversityFellowship, tip: 'Check regional, first-gen, or diversity/inclusion travel fellowships.' },
    { ok: state.hasItemizedBudget, tip: 'Draft an itemized budget: registration, flights, lodging, poster print, local transit.' },
    { ok: state.hasPiSupportLetter, tip: 'Prepare acceptance proof + brief PI support letter + 1-paragraph impact statement.' },
  ];
  const readyCount = entries.filter((e) => e.ok).length;
  const total = entries.length;
  const score = Math.round((readyCount / total) * 100);
  const verdict = score >= 85 ? 'PASS' : score >= 50 ? 'WARN' : 'FAIL';
  return { readyCount, total, score, verdict, tips: entries.filter((e) => !e.ok).map((e) => e.tip) };
}
