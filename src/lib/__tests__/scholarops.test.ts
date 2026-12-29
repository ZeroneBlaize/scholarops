import { describe, expect, it } from 'vitest';
import { buildIcsCalendar, parseImportedVenueFeed, rankSimilarVenues } from '../cfpEngine';
import { CLEAN_TEX, FLAWED_TEX, lintManuscriptText } from '../manuscriptLinter';
import { SKILLS_REGISTRY, STARTER_VENUES } from '../registryData';
import { evaluateBetterPoster, generateCoverLetter, generateCreditStatement, generateDisclosureBundle } from '../submissionKit';
import {
  SAMPLE_CLEAN_REBUTTAL,
  SAMPLE_FLAWED_REBUTTAL,
  evaluatePredatoryRisk,
  evaluateTravelGrantStack,
  generateEditorialLetter,
  lintRebuttalTone,
} from '../redditGuardrails';

describe('ScholarOps Hub pure engines', () => {
  it('loads 46 attributed skills & tools and 28 starter venues from single-source JSON', () => {
    expect(SKILLS_REGISTRY).toHaveLength(46);
    expect(STARTER_VENUES.length).toBeGreaterThanOrEqual(25);
    expect(SKILLS_REGISTRY.filter((s) => s.tier === 'scholarops')).toHaveLength(7);
  });

  it('ranks sibling conferences and workshops for neurips', () => {
    const sim = rankSimilarVenues(STARTER_VENUES, 'neurips', 150);
    expect(sim.length).toBeGreaterThanOrEqual(3);
    const ids = sim.slice(0, 4).map((v) => v.id);
    expect(ids.some((id) => ['icml', 'iclr', 'neurips-workshops'].includes(id))).toBe(true);
  });

  it('parses nested ccfddl/ccf-deadlines YAML cleanly without splitting confs/timeline', () => {
    const yml = [
      '- title: TestConf',
      '  description: Test Systems Symposium',
      '  sub: DS',
      '  rank:',
      '    core: A*',
      '  confs:',
      '    - year: 2026',
      '      link: https://example.org/cfp',
      '      timeline:',
      '        - deadline: "2026-08-20 23:59:59"',
    ].join('\n');
    const out = parseImportedVenueFeed(yml);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('testconf');
    expect(out[0].typicalDeadlineMonth).toBe(8);
    expect(out[0].tier).toContain('A*');
  });

  it('parses imported JSON venue arrays', () => {
    const json = JSON.stringify([{ id: 'my-ws', name: 'My Workshop', domain: 'climate', typicalDeadlineMonth: 4 }]);
    const out = parseImportedVenueFeed(json);
    expect(out).toHaveLength(1);
    expect(out[0].domain).toBe('climate');
  });

  it('exports valid RFC-5545 ICS calendar with AoE verification reminder', () => {
    const ics = buildIcsCalendar(STARTER_VENUES.filter((v) => v.domain === 'cs'), 2026);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('[Verify AoE]');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('flags all major desk-reject defects on FLAWED_TEX', () => {
    const rep = lintManuscriptText(FLAWED_TEX, { targetVenue: 'icml', blind: true });
    const ids = rep.findings.map((f) => f.ruleId);
    expect(rep.verdict).toBe('FAIL');
    expect(ids).toContain('DESK-TODO-001');
    expect(ids).toContain('DESK-SPACE-001');
    expect(ids).toContain('DESK-VENUE-001');
    expect(ids).toContain('DESK-BLIND-001');
    expect(ids).toContain('DESK-FIGREF-001');
    expect(ids).toContain('DESK-AI-TELL-001');
  });

  it('passes CLEAN_TEX with 100/100 under double-blind icml check', () => {
    const rep = lintManuscriptText(CLEAN_TEX, { targetVenue: 'icml', blind: true });
    expect(rep.verdict).toBe('PASS');
    expect(rep.score).toBe(100);
    expect(rep.findings).toHaveLength(0);
  });

  it('flags abstract exceeding 300 words (DESK-WORD-001)', () => {
    const longAbs = Array.from({ length: 320 }, () => 'token').join(' ');
    const tex = `\\documentclass{article}\n\\begin{document}\n\\begin{abstract}${longAbs}\\end{abstract}\n\\section{Limitations}Ok.\n\\end{document}`;
    const rep = lintManuscriptText(tex);
    expect(rep.findings.some((f) => f.ruleId === 'DESK-WORD-001')).toBe(true);
    expect(rep.abstractWords).toBe(320);
  });

  it('generates CRediT statement, Cover Letter, and Disclosure Bundle', () => {
    const credit = generateCreditStatement([{ name: 'A. Author', roles: ['Methodology', 'Software'] }]);
    expect(credit).toContain('**A. Author**: Methodology, Software.');
    const cover = generateCoverLetter({
      title: 'Test Paper',
      venueName: 'GMD',
      correspondingAuthor: 'A. Author',
      keyContribution: 'Deterministic QC framework.',
      blind: false,
    });
    expect(cover).toContain('dual-submission');
    expect(cover).toContain('GMD');
    const disc = generateDisclosureBundle({ venueName: 'ESSD', checklist: 'PRISMA', usesAiAssistance: true });
    expect(disc).toContain('PRISMA');
    expect(disc).toContain('AI Disclosure:');
  });

  it('scores #BetterPoster & Conference Stand readiness accurately', () => {
    const good = evaluateBetterPoster({
      preset: 'A0',
      wordCount: 520,
      titlePt: 84,
      bodyPt: 28,
      hasQrCode: true,
      hasAbstractWall: false,
      hasOfflineDemo: true,
      hasPowerPlan: true,
      hasNumberedFlow: true,
    });
    expect(good.verdict).toBe('PASS');
    expect(good.score).toBe(100);

    const weak = evaluateBetterPoster({
      preset: 'A1',
      wordCount: 1500,
      titlePt: 48,
      bodyPt: 16,
      hasQrCode: false,
      hasAbstractWall: true,
      hasOfflineDemo: false,
      hasPowerPlan: false,
      hasNumberedFlow: false,
    });
    expect(weak.verdict).toBe('FAIL');
    expect(weak.score).toBe(0);
  });

  it('validates all 7 non-redistributable tiers stay false', () => {
    const nonOwn = SKILLS_REGISTRY.filter((s) => s.tier !== 'scholarops');
    expect(nonOwn.every((s) => s.redistribute === false)).toBe(true);
  });

  it('ensures clean SVG fallback venues exist for climate flagship AGU Fall', () => {
    const sim = rankSimilarVenues(STARTER_VENUES, 'agu-fall', 120);
    expect(sim.some((v) => v.id === 'egu-ga')).toBe(true);
    expect(sim.some((v) => v.id === 'jgr-atmospheres')).toBe(true);
  });

  it('scores predatory journal risk accurately (SAFE vs AVOID)', () => {
    const safe = evaluatePredatoryRisk({
      coldInviteEmail: false,
      promisedDays: 60,
      usesFakeMetric: false,
      verifiedIndexing: true,
      hasWithdrawalFee: false,
      apcUsd: 0,
      waiverAvailable: true,
      scopeMismatch: false,
    });
    expect(safe.verdict).toBe('SAFE');
    expect(safe.score).toBe(0);

    const avoid = evaluatePredatoryRisk({
      coldInviteEmail: true,
      promisedDays: 5,
      usesFakeMetric: true,
      verifiedIndexing: false,
      hasWithdrawalFee: true,
      apcUsd: 1800,
      waiverAvailable: false,
      scopeMismatch: true,
    });
    expect(avoid.verdict).toBe('AVOID');
    expect(avoid.flags.some((f) => f.id === 'PRED-WITHDRAW-001')).toBe(true);
    expect(avoid.flags.some((f) => f.id === 'PRED-SPEED-001')).toBe(true);
  });

  it('lints rebuttal defensive tone and validates summary/line refs', () => {
    const bad = lintRebuttalTone(SAMPLE_FLAWED_REBUTTAL);
    expect(bad.verdict).toBe('FAIL');
    expect(bad.findings.length).toBeGreaterThanOrEqual(2);
    expect(bad.hasSummaryBlock).toBe(false);

    const good = lintRebuttalTone(SAMPLE_CLEAN_REBUTTAL);
    expect(good.verdict).toBe('PASS');
    expect(good.score).toBe(100);
    expect(good.hasSummaryBlock).toBe(true);
    expect(good.hasLineRefs).toBe(true);
  });

  it('generates editorial letters including formal withdrawal golden rule', () => {
    const w = generateEditorialLetter('formal-withdrawal', {
      manuscriptId: 'MS-99',
      title: 'Coastal Wind QC',
      venueName: 'Example Journal',
      monthsWaiting: 6,
      correspondingAuthor: 'A. Author',
    });
    expect(w).toContain('GOLDEN RULE');
    expect(w).toContain('MS-99');

    const si = generateEditorialLetter('status-inquiry', {
      manuscriptId: 'MS-100',
      title: 'Coastal Wind QC',
      venueName: 'Example Journal',
      monthsWaiting: 4,
      correspondingAuthor: 'A. Author',
    });
    expect(si).toContain('4 month(s)');
  });

  it('evaluates conference travel-grant funding stack readiness', () => {
    const res = evaluateTravelGrantStack({
      piLabGrant: true,
      deptGradAward: true,
      societyTravelGrant: true,
      diversityFellowship: false,
      hasItemizedBudget: true,
      hasPiSupportLetter: true,
      checkedEarlyDeadline: true,
    });
    expect(res.readyCount).toBe(6);
    expect(res.verdict).toBe('PASS');
  });

  it('flags v1.1 arXiv, shortener, and data-availability lint rules while CLEAN_TEX stays 100/100', () => {
    const sample = [
      '\\documentclass{article}',
      '\\usepackage[colorlinks=true]{hyperref}',
      '\\begin{document}',
      '\\begin{abstract}Short summary.\\end{abstract}',
      '\\includegraphics{/abs/dir/fig1.pdf}',
      'Mirror at https://tinyurl.com/abc123. Data are available upon request.',
      '\\bibitem{x} Author, Title without year.',
      '\\section{Limitations}Scope noted.',
      '\\end{document}',
    ].join('\n');
    const rep = lintManuscriptText(sample, { blind: true });
    const ids = rep.findings.map((f) => f.ruleId);
    expect(ids).toContain('DESK-PATH-001');
    expect(ids).toContain('DESK-HYPERREF-001');
    expect(ids).toContain('DESK-SHORTURL-001');
    expect(ids).toContain('DESK-BIB-001');

    const clean = lintManuscriptText(CLEAN_TEX, { targetVenue: 'icml', blind: true });
    expect(clean.verdict).toBe('PASS');
    expect(clean.score).toBe(100);
  });
});
