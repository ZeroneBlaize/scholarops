import type { LintFinding, LintReport } from '../types';

const RIVAL_KEYWORDS: Record<string, string[]> = {
  icml: ['neurips', 'iclr', 'acl'],
  neurips: ['icml', 'iclr', 'cvpr'],
  iclr: ['neurips', 'icml', 'acl'],
  'ieee-tse': ['springer', 'elsevier', 'mdpi', 'acm trans'],
  gmd: ['ieee access', 'mdpi', 'neurips'],
  'agu-fall': ['egu general', 'ams annual'],
};

const AI_TELLS = [
  'delve into',
  'in the realm of',
  'pivotal role',
  'tapestry of',
  'testament to',
  'it is worth noting that',
  'comprehensive overview',
];

export const FLAWED_TEX = `\\documentclass{article}
\\author{Alex Researcher, State University}
\\begin{document}
\\begin{abstract}
We delve into a tapestry of methods to evaluate monsoon wind anomalies. Our submission targets NeurIPS and leaves TODO: add final p-values.
\\end{abstract}
\\vspace{-8pt}
\\section{Results}
As we showed in our previous work, Fig.~\\ref{fig:missing} improves accuracy. Source code is at https://github.com/example/private-lab-repo.
\\begin{figure}
\\caption{Unreferenced plot}
\\label{fig:unused}
\\end{figure}
\\end{document}`;

export const CLEAN_TEX = `\\documentclass{article}
\\author{Anonymous Authors}
\\begin{document}
\\begin{abstract}
We evaluate deterministic quality-control rules across twelve coastal wind stations and compare baseline filtering against cross-channel physical bounds.
\\end{abstract}
\\section{Results}
Figure~\\ref{fig:qc} summarizes flag distributions across all stations.
\\begin{figure}
\\caption{QARTOD flag distribution}
\\label{fig:qc}
\\end{figure}
\\section{Limitations}
Historical records prior to 2018 lacked independent gust anemometers.
\\end{document}`;

export function lintManuscriptText(
  text: string,
  options: { targetVenue?: string | null; blind?: boolean } = {},
): LintReport {
  const { targetVenue = null, blind = false } = options;
  const findings: LintFinding[] = [];
  const lines = text.split(/\r?\n/);

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine.replace(/(^|[^\\])%.*$/, '$1');

    if (/\b(TODO|TBD|FIXME|XXX)\b|\[INSERT\b|\\cite\{\?\}|\?\?/i.test(line)) {
      findings.push({
        ruleId: 'DESK-TODO-001',
        severity: 'fail',
        line: lineNum,
        message: `Unresolved placeholder detected: "${rawLine.trim().slice(0, 72)}"`,
      });
    }
    if (/\\vspace\s*\{\s*-|\\renewcommand\s*\{\s*\\baselinestretch|\\addtolength\s*\{\s*\\textheight|\\linespread\s*\{\s*0?\.[0-8]/i.test(line)) {
      findings.push({
        ruleId: 'DESK-SPACE-001',
        severity: 'fail',
        line: lineNum,
        message: 'LaTeX spacing/margin tampering detected (common automated desk-reject trigger).',
      });
    }
    if (targetVenue && RIVAL_KEYWORDS[targetVenue]) {
      for (const kw of RIVAL_KEYWORDS[targetVenue]) {
        const re = new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'i');
        if (re.test(line) && !/\\cite|\\bibitem|proceedings|conference|workshop|published at|appeared in/i.test(line)) {
          findings.push({
            ruleId: 'DESK-VENUE-001',
            severity: 'fail',
            line: lineNum,
            message: `Possible leftover venue name "${kw}" while targeting "${targetVenue}".`,
          });
        }
      }
    }
    if (blind) {
      if (/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/i.test(line) && !/anonymous/i.test(line)) {
        findings.push({
          ruleId: 'DESK-BLIND-001',
          severity: 'fail',
          line: lineNum,
          message: 'Non-anonymous GitHub URL found in double-blind manuscript.',
        });
      }
      if (/\\author\s*\{[^}]*\}/i.test(line) && !/anonymous/i.test(line)) {
        findings.push({
          ruleId: 'DESK-BLIND-001',
          severity: 'fail',
          line: lineNum,
          message: 'Non-anonymous \\author{} block detected in double-blind mode.',
        });
      }
      if (/\bin our previous (work|paper|study)\b|\bwe previously (proposed|showed)\b/i.test(line)) {
        findings.push({
          ruleId: 'DESK-BLIND-001',
          severity: 'warn',
          line: lineNum,
          message: 'Self-identifying phrasing ("in our previous work") — switch to third-person for blind review.',
        });
      }
    }
  });

  if (/\\documentclass/i.test(text) && !/\\begin\{abstract\}/i.test(text)) {
    findings.push({ ruleId: 'DESK-ORPHAN-001', severity: 'warn', line: 1, message: 'Missing \\begin{abstract} section.' });
  }
  if (!/limitations?|data availability|ethics/i.test(text)) {
    findings.push({ ruleId: 'DESK-ORPHAN-001', severity: 'warn', line: 1, message: 'No Limitations, Data Availability, or Ethics section detected.' });
  }

  const absMatch = text.match(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/i);
  const abstractWords = absMatch
    ? absMatch[1].replace(/\\[a-zA-Z]+\*?(\{[^}]*\})?/g, ' ').trim().split(/\s+/).filter(Boolean).length
    : 0;
  if (abstractWords > 300) {
    findings.push({
      ruleId: 'DESK-WORD-001',
      severity: 'warn',
      line: 1,
      message: `Abstract has ${abstractWords} words (> 300-word typical conference/journal budget).`,
    });
  }

  const labels = new Set<string>();
  for (const m of text.matchAll(/\\label\{([^}]+)\}/g)) labels.add(m[1].trim());
  const refs = new Set<string>();
  for (const m of text.matchAll(/\\(?:auto|c|C|eq)?ref\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) refs.add(part.trim());
  }
  for (const lbl of labels) {
    if (/^(fig|tab):/i.test(lbl) && !refs.has(lbl)) {
      findings.push({
        ruleId: 'DESK-FIGREF-001',
        severity: 'warn',
        line: 1,
        message: `Unreferenced label "${lbl}" — cite every figure/table in body prose.`,
      });
    }
  }
  for (const r of refs) {
    if (!labels.has(r) && !/\?/.test(r)) {
      findings.push({
        ruleId: 'DESK-FIGREF-001',
        severity: 'fail',
        line: 1,
        message: `Broken reference \\ref{${r}} — no matching \\label{${r}} found.`,
      });
    }
  }

  const lower = text.toLowerCase();
  const hits = AI_TELLS.filter((phrase) => lower.includes(phrase));
  if (hits.length > 0) {
    findings.push({
      ruleId: 'DESK-AI-TELL-001',
      severity: 'warn',
      line: 1,
      message: `AI-tell prose phrase(s) found (${hits.join(', ')}) — run humanizer pass.`,
    });
  }

  const failCount = findings.filter((f) => f.severity === 'fail').length;
  const warnCount = findings.filter((f) => f.severity === 'warn').length;
  const score = Math.max(0, 100 - failCount * 18 - warnCount * 7);
  const verdict = failCount > 0 ? 'FAIL' : warnCount > 0 ? 'WARN' : 'PASS';
  return { findings, failCount, warnCount, abstractWords, score, verdict };
}
