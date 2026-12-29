export type SkillTier = 'upstream' | 'workspace' | 'scholarops' | 'zero-ai-tool';
export type VenueDomain = 'cs' | 'climate' | 'hardware' | 'interdisciplinary';
export type VenueKind = 'conference' | 'journal' | 'workshop' | 'special-issue';
export type StageCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'Z';

export interface SkillEntry {
  id: string;
  stage: StageCode;
  tier: SkillTier;
  author: string;
  license: string;
  redistribute: boolean;
  sourceUrl: string | null;
  localRelPath: string;
  guardrail: string;
  role: string;
}

export interface VenueEntry {
  id: string;
  name: string;
  kind: VenueKind;
  domain: VenueDomain;
  tier: string;
  typicalDeadlineMonth: number | 'rolling';
  typicalNoticeMonth: number | null;
  blindPolicy: 'double-blind' | 'single-blind' | 'open';
  pageLimit: string;
  apcModel: 'free' | 'hybrid' | 'oa-apc' | 'diamond-oa';
  tags: string[];
  similarIds: string[];
  cfpNote: string;
  similarityScore?: number;
}

export interface LintFinding {
  ruleId: string;
  severity: 'fail' | 'warn';
  line: number;
  message: string;
}

export interface LintReport {
  findings: LintFinding[];
  failCount: number;
  warnCount: number;
  abstractWords: number;
  score: number;
  verdict: 'PASS' | 'WARN' | 'FAIL';
}

export interface StageState {
  code: StageCode;
  title: string;
  status: 'pending' | 'in_progress' | 'pass' | 'fix_first' | 'doc_limit';
  primarySkill: string;
  notes: string;
}

export interface PaperProject {
  id: string;
  title: string;
  primaryVenue: string;
  fallbackVenues: string[];
  stages: StageState[];
}

export interface CreditAuthor {
  name: string;
  roles: string[];
}

export interface PosterAuditInput {
  preset: 'A0' | 'A1' | 'custom';
  wordCount: number;
  titlePt: number;
  bodyPt: number;
  hasQrCode: boolean;
  hasAbstractWall: boolean;
  hasOfflineDemo: boolean;
  hasPowerPlan: boolean;
  hasNumberedFlow: boolean;
}

export interface PosterAuditResult {
  score: number;
  verdict: 'PASS' | 'WARN' | 'FAIL';
  checks: { label: string; ok: boolean; tip: string }[];
}

export interface PortfolioRepoItem {
  name: string;
  readiness: number;
  hasReadme: boolean;
  hasLicense: boolean;
  hasTests: boolean;
  hasCi: boolean;
  recommendedTracks: string[];
}

export interface PredatoryCheckInput {
  coldInviteEmail: boolean;
  promisedDays: number;
  usesFakeMetric: boolean;
  verifiedIndexing: boolean;
  hasWithdrawalFee: boolean;
  apcUsd: number;
  waiverAvailable: boolean;
  scopeMismatch: boolean;
}

export interface PredatoryCheckResult {
  score: number;
  verdict: 'SAFE' | 'VERIFY' | 'AVOID';
  flags: { id: string; severity: 'fail' | 'warn'; message: string }[];
  checklist: string[];
}

export interface RebuttalToneFinding {
  phrase: string;
  suggestion: string;
  line: number;
  severity: 'fail' | 'warn';
}

export interface RebuttalAuditResult {
  score: number;
  verdict: 'PASS' | 'WARN' | 'FAIL';
  findings: RebuttalToneFinding[];
  hasSummaryBlock: boolean;
  hasLineRefs: boolean;
}

export type EditorialLetterKind =
  | 'status-inquiry'
  | 'soft-deadline'
  | 'formal-withdrawal'
  | 'transfer-decline';

export interface TravelGrantState {
  piLabGrant: boolean;
  deptGradAward: boolean;
  societyTravelGrant: boolean;
  diversityFellowship: boolean;
  hasItemizedBudget: boolean;
  hasPiSupportLetter: boolean;
  checkedEarlyDeadline: boolean;
}
