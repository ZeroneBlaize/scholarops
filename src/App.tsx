import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileWarning,
  Layers,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Terminal,
  Upload,
} from 'lucide-react';
import { buildIcsCalendar, monthLabel, parseImportedVenueFeed, rankSimilarVenues } from './lib/cfpEngine';
import { CLEAN_TEX, FLAWED_TEX, lintManuscriptText } from './lib/manuscriptLinter';
import {
  CAMERA_READY_GUARDRAIL,
  GREEN_OA_POLICY_MATRIX,
  REBUTTAL_TEMPLATES,
  SAMPLE_CLEAN_REBUTTAL,
  SAMPLE_FLAWED_REBUTTAL,
  evaluatePredatoryRisk,
  evaluateTravelGrantStack,
  generateEditorialLetter,
  lintRebuttalTone,
} from './lib/redditGuardrails';
import { SAMPLE_PORTFOLIO, SKILLS_REGISTRY, STARTER_VENUES, ZERO_AI_TOOLS } from './lib/registryData';
import {
  CREDIT_ROLES,
  DEFAULT_PAPERS,
  DEFAULT_STAGES,
  evaluateBetterPoster,
  generateCoverLetter,
  generateCreditStatement,
  generateDisclosureBundle,
} from './lib/submissionKit';
import type {
  CreditAuthor,
  EditorialLetterKind,
  PaperProject,
  PosterAuditInput,
  PredatoryCheckInput,
  StageState,
  TravelGrantState,
  VenueDomain,
  VenueEntry,
} from './types';

type TabId = 'lifecycle' | 'cfp' | 'linter' | 'kit' | 'preflight';
type KitSubTab = 'submission' | 'rebuttal' | 'poster';
const THEME_KEY = 'scholarops_theme_v1';
const PAPERS_KEY = 'scholarops_papers_v1';

function downloadText(content: string, filename: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [tab, setTab] = useState<TabId>('lifecycle');
  const [copiedKey, setCopiedKey] = useState<string>('');

  // Multi-paper lifecycle manager
  const [papers, setPapers] = useState<PaperProject[]>(() => {
    try {
      const saved = localStorage.getItem(PAPERS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as PaperProject[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch { /* ignore */ }
    return DEFAULT_PAPERS;
  });
  const [activePaperId, setActivePaperId] = useState<string>(DEFAULT_PAPERS[0].id);
  const [newPaperTitle, setNewPaperTitle] = useState('');
  const [skillFilter, setSkillFilter] = useState<'all' | 'upstream' | 'workspace' | 'scholarops' | 'zero-ai-tool'>('all');
  const [skillQuery, setSkillQuery] = useState('');
  const paperFileRef = useRef<HTMLInputElement | null>(null);

  // CFP Radar
  const [extraVenues, setExtraVenues] = useState<VenueEntry[]>([]);
  const [domainFilter, setDomainFilter] = useState<'all' | VenueDomain>('all');
  const [selectedVenueId, setSelectedVenueId] = useState<string>('neurips');
  const [customVenueName, setCustomVenueName] = useState('');
  const [customVenueMonth, setCustomVenueMonth] = useState<string>('6');
  const [importYamlText, setImportYamlText] = useState('');
  const [importMsg, setImportMsg] = useState('');
  const [predatoryInput, setPredatoryInput] = useState<PredatoryCheckInput>({
    coldInviteEmail: false,
    promisedDays: 45,
    usesFakeMetric: false,
    verifiedIndexing: true,
    hasWithdrawalFee: false,
    apcUsd: 0,
    waiverAvailable: true,
    scopeMismatch: false,
  });

  // Desk-Reject Linter
  const [texText, setTexText] = useState<string>(FLAWED_TEX);
  const [lintTarget, setLintTarget] = useState<string>('icml');
  const [lintBlind, setLintBlind] = useState<boolean>(true);
  const texFileRef = useRef<HTMLInputElement | null>(null);

  // Submission & Stand Kit
  const [kitSubTab, setKitSubTab] = useState<KitSubTab>('submission');
  const [rebuttalText, setRebuttalText] = useState<string>(SAMPLE_FLAWED_REBUTTAL);
  const [letterKind, setLetterKind] = useState<EditorialLetterKind>('status-inquiry');
  const [letterMsId, setLetterMsId] = useState<string>('MS-2026-0412');
  const [letterMonths, setLetterMonths] = useState<number>(4);
  const [travelState, setTravelState] = useState<TravelGrantState>({
    piLabGrant: false,
    deptGradAward: false,
    societyTravelGrant: false,
    diversityFellowship: false,
    hasItemizedBudget: true,
    hasPiSupportLetter: false,
    checkedEarlyDeadline: true,
  });
  const [authors, setAuthors] = useState<CreditAuthor[]>([
    { name: 'Sahil Deshpande', roles: ['Conceptualization', 'Methodology', 'Software', 'Writing – original draft'] },
  ]);
  const [newAuthorName, setNewAuthorName] = useState('');
  const [coverContribution, setCoverContribution] = useState('We introduce a deterministic, zero-AI quality-control suite that eliminates manual table, figure, and anonymity errors before peer review.');
  const [checklistType, setChecklistType] = useState<'PRISMA' | 'CONSORT' | 'STROBE' | 'NeurIPS-ICML' | 'ACM-Artifact'>('NeurIPS-ICML');
  const [usesAiAssist, setUsesAiAssist] = useState(true);
  const [poster, setPoster] = useState<PosterAuditInput>({
    preset: 'A0',
    wordCount: 540,
    titlePt: 82,
    bodyPt: 26,
    hasQrCode: true,
    hasAbstractWall: false,
    hasOfflineDemo: true,
    hasPowerPlan: true,
    hasNumberedFlow: true,
  });
  const [pitchGoalSec, setPitchGoalSec] = useState<30 | 60 | 180>(60);
  const [pitchElapsed, setPitchElapsed] = useState<number>(0);
  const [pitchRunning, setPitchRunning] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
  }, [theme]);

  useEffect(() => {
    try { localStorage.setItem(PAPERS_KEY, JSON.stringify(papers)); } catch { /* ignore */ }
  }, [papers]);

  useEffect(() => {
    if (!pitchRunning) return;
    const id = window.setInterval(() => setPitchElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [pitchRunning]);

  const activePaper = useMemo(
    () => papers.find((p) => p.id === activePaperId) ?? papers[0],
    [papers, activePaperId],
  );
  const allVenues = useMemo(() => [...STARTER_VENUES, ...extraVenues], [extraVenues]);
  const filteredVenues = useMemo(
    () => allVenues.filter((v) => domainFilter === 'all' || v.domain === domainFilter),
    [allVenues, domainFilter],
  );
  const selectedVenue = useMemo(
    () => allVenues.find((v) => v.id === selectedVenueId) ?? allVenues[0],
    [allVenues, selectedVenueId],
  );
  const fallbackVenues = useMemo(
    () => rankSimilarVenues(allVenues, selectedVenue.id, 120).slice(0, 5),
    [allVenues, selectedVenue],
  );
  const lintReport = useMemo(
    () => lintManuscriptText(texText, { targetVenue: lintTarget || null, blind: lintBlind }),
    [texText, lintTarget, lintBlind],
  );
  const filteredSkills = useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    return SKILLS_REGISTRY.filter((s) => {
      if (skillFilter !== 'all' && s.tier !== skillFilter) return false;
      if (!q) return true;
      return `${s.id} ${s.role} ${s.guardrail} ${s.author} ${s.stage}`.toLowerCase().includes(q);
    });
  }, [skillFilter, skillQuery]);

  const creditText = useMemo(() => generateCreditStatement(authors), [authors]);
  const coverText = useMemo(() => generateCoverLetter({
    title: activePaper.title,
    venueName: selectedVenue.name,
    correspondingAuthor: authors[0]?.name ?? 'Author',
    keyContribution: coverContribution,
    blind: lintBlind,
  }), [activePaper.title, selectedVenue.name, authors, coverContribution, lintBlind]);
  const disclosureText = useMemo(() => generateDisclosureBundle({
    venueName: selectedVenue.name,
    checklist: checklistType,
    usesAiAssistance: usesAiAssist,
  }), [selectedVenue.name, checklistType, usesAiAssist]);
  const posterReport = useMemo(() => evaluateBetterPoster(poster), [poster]);
  const predatoryReport = useMemo(() => evaluatePredatoryRisk(predatoryInput), [predatoryInput]);
  const rebuttalReport = useMemo(() => lintRebuttalTone(rebuttalText), [rebuttalText]);
  const editorialLetter = useMemo(() => generateEditorialLetter(letterKind, {
    manuscriptId: letterMsId,
    title: activePaper.title,
    venueName: selectedVenue.name,
    monthsWaiting: letterMonths,
    correspondingAuthor: authors[0]?.name ?? 'Corresponding Author',
  }), [letterKind, letterMsId, activePaper.title, selectedVenue.name, letterMonths, authors]);
  const travelReport = useMemo(() => evaluateTravelGrantStack(travelState), [travelState]);

  const passStages = activePaper.stages.filter((s) => s.status === 'pass').length;
  const copyText = (key: string, txt: string) => {
    void navigator.clipboard?.writeText(txt).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((c) => (c === key ? '' : c)), 1400);
  };

  const updateStageStatus = (code: StageState['code'], status: StageState['status']) => {
    setPapers((prev) => prev.map((p) => (
      p.id !== activePaper.id ? p : {
        ...p,
        stages: p.stages.map((s) => (s.code === code ? { ...s, status } : s)),
      }
    )));
  };

  const addPaper = () => {
    const t = newPaperTitle.trim();
    if (!t) return;
    const next: PaperProject = {
      id: `paper-${Date.now()}`,
      title: t,
      primaryVenue: selectedVenue.id,
      fallbackVenues: fallbackVenues.slice(0, 3).map((v) => v.id),
      stages: DEFAULT_STAGES.map((s) => ({ ...s })),
    };
    setPapers((prev) => [next, ...prev]);
    setActivePaperId(next.id);
    setNewPaperTitle('');
  };

  const handleImportYaml = () => {
    try {
      const parsed = parseImportedVenueFeed(importYamlText);
      if (!parsed.length) {
        setImportMsg('No venues found. Paste ccf-deadlines / ai-deadlines YAML or JSON array.');
        return;
      }
      setExtraVenues((prev) => [...prev, ...parsed]);
      setImportMsg(`Imported ${parsed.length} venue(s) into local radar.`);
      setImportYamlText('');
    } catch (e) {
      setImportMsg(e instanceof Error ? e.message : 'Failed to parse feed.');
    }
  };

  const addCustomVenue = () => {
    const name = customVenueName.trim();
    if (!name) return;
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const m = Number(customVenueMonth);
    const v: VenueEntry = {
      id: id || `custom-${Date.now()}`,
      name,
      kind: 'conference',
      domain: domainFilter === 'all' ? 'interdisciplinary' : domainFilter,
      tier: 'Custom',
      typicalDeadlineMonth: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 'rolling',
      typicalNoticeMonth: null,
      blindPolicy: 'double-blind',
      pageLimit: 'check CFP',
      apcModel: 'free',
      tags: ['custom', domainFilter === 'all' ? 'interdisciplinary' : domainFilter],
      similarIds: fallbackVenues.slice(0, 2).map((f) => f.id),
      cfpNote: 'Verify exact current-year AoE date on official CFP page.',
    };
    setExtraVenues((prev) => [...prev, v]);
    setSelectedVenueId(v.id);
    setCustomVenueName('');
  };

  const toggleRole = (authorIdx: number, role: string) => {
    setAuthors((prev) => prev.map((a, idx) => {
      if (idx !== authorIdx) return a;
      const has = a.roles.includes(role);
      return { ...a, roles: has ? a.roles.filter((r) => r !== role) : [...a.roles, role] };
    }));
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">SO</div>
          <div>
            <div className="brand-name">ScholarOps</div>
            <div className="brand-sub">Zero-AI A-to-Z Research, Journal &amp; Conference Hub</div>
          </div>
        </div>

        <nav className="main-nav" aria-label="Primary navigation">
          <button type="button" className={tab === 'lifecycle' ? 'active' : ''} onClick={() => setTab('lifecycle')}>
            <Layers size={13} /> Lifecycle &amp; Skills
          </button>
          <button type="button" className={tab === 'cfp' ? 'active' : ''} onClick={() => setTab('cfp')}>
            <CalendarClock size={13} /> CFP Radar
          </button>
          <button type="button" className={tab === 'linter' ? 'active' : ''} onClick={() => setTab('linter')}>
            <FileWarning size={13} /> Desk-Reject Lint
            {lintReport.findings.length > 0 && <span className="nav-badge">{lintReport.findings.length}</span>}
          </button>
          <button type="button" className={tab === 'kit' ? 'active' : ''} onClick={() => setTab('kit')}>
            <ClipboardCheck size={13} /> Submission &amp; Stand
          </button>
          <button type="button" className={tab === 'preflight' ? 'active' : ''} onClick={() => setTab('preflight')}>
            <Terminal size={13} /> Preflight &amp; CLI
          </button>
        </nav>

        <div className="topbar-actions">
          <button type="button" className="btn small" onClick={() => { setTexText(CLEAN_TEX); setTab('linter'); }}>
            <CheckCircle2 size={13} /> Clean Demo
          </button>
          <button type="button" className="btn small primary" onClick={() => { setTexText(FLAWED_TEX); setTab('linter'); }}>
            Flawed Demo
          </button>
          <button type="button" className="icon-btn" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}>
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </button>
        </div>
      </header>

      <main className="main-content">
        <section className="kpi-row" aria-label="Hub summary">
          <div className="kpi-card">
            <div className="kpi-label">Skills &amp; Tools Indexed</div>
            <div className="kpi-value">{SKILLS_REGISTRY.length}</div>
            <div className="kpi-note">29 upstream · 7 ScholarOps · 8 Zero-AI</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Active Paper Progress</div>
            <div className="kpi-value pass">{passStages}/{activePaper.stages.length}</div>
            <div className="kpi-note">{papers.length} paper(s) tracked locally</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Venues Tracked</div>
            <div className="kpi-value">{allVenues.length}</div>
            <div className="kpi-note">{extraVenues.length} imported/custom · .ics ready</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Desk-Reject Verdict</div>
            <div className={`kpi-value ${lintReport.verdict.toLowerCase()}`}>{lintReport.verdict} {lintReport.score}/100</div>
            <div className="kpi-note">{lintReport.failCount} fail · {lintReport.warnCount} warn</div>
          </div>
        </section>

        {tab === 'lifecycle' && (
          <>
            <section className="card">
              <div className="card-head">
                <h2 className="card-title"><Layers size={15} /> Multi-Paper A→I Lifecycle Manager</h2>
                <div className="row-actions">
                  <select className="select" aria-label="Active paper project" value={activePaper.id} onChange={(e) => setActivePaperId(e.target.value)}>
                    {papers.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                  </select>
                  <input ref={paperFileRef} type="file" hidden accept=".json" onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      const raw = JSON.parse((await f.text()).replace(/^\uFEFF/, '')) as PaperProject;
                      if (raw && raw.title && Array.isArray(raw.stages)) {
                        const imported = { ...raw, id: raw.id || `imp-${Date.now()}` };
                        setPapers((prev) => [imported, ...prev]);
                        setActivePaperId(imported.id);
                      }
                    } catch { /* ignore invalid JSON */ }
                  }} />
                  <button type="button" className="btn small" onClick={() => paperFileRef.current?.click()}><Upload size={12} /> Import JSON</button>
                  <button type="button" className="btn small" onClick={() => downloadText(JSON.stringify(activePaper, null, 2), `${activePaper.id}.json`, 'application/json')}>
                    <Download size={12} /> Export JSON
                  </button>
                </div>
              </div>
              <div className="row-actions" style={{ marginBottom: 10 }}>
                <input className="input" style={{ flex: '1 1 240px' }} placeholder="New paper / project title..." value={newPaperTitle} onChange={(e) => setNewPaperTitle(e.target.value)} />
                <button type="button" className="btn small primary" onClick={addPaper}><Plus size={13} /> Track Paper</button>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Stage</th><th>Workflow</th><th>Primary Skill / Guardrail</th><th>Status</th><th>Notes</th></tr></thead>
                  <tbody>
                    {activePaper.stages.map((st) => (
                      <tr key={st.code}>
                        <td><span className="pill info">{st.code}</span></td>
                        <td><strong>{st.title}</strong></td>
                        <td className="mono">{st.primarySkill}</td>
                        <td>
                          <select className="select" aria-label={`Status for stage ${st.code}`} value={st.status} onChange={(e) => updateStageStatus(st.code, e.target.value as StageState['status'])}>
                            <option value="pending">Pending</option>
                            <option value="in_progress">In Progress</option>
                            <option value="pass">PASS</option>
                            <option value="fix_first">FIX-FIRST</option>
                            <option value="doc_limit">DOC-LIMIT</option>
                          </select>
                        </td>
                        <td className="muted">{st.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <div className="card-head">
                <h2 className="card-title">Attributed 46-Entry Skill &amp; Tool Registry</h2>
                <div className="row-actions">
                  <input className="input" placeholder="Search skills, stages, authors..." value={skillQuery} onChange={(e) => setSkillQuery(e.target.value)} />
                  <select className="select" aria-label="Filter skill tier" value={skillFilter} onChange={(e) => setSkillFilter(e.target.value as typeof skillFilter)}>
                    <option value="all">All Tiers ({SKILLS_REGISTRY.length})</option>
                    <option value="upstream">Upstream (29)</option>
                    <option value="workspace">Workspace (2)</option>
                    <option value="scholarops">ScholarOps (7)</option>
                    <option value="zero-ai-tool">Zero-AI Tools (8)</option>
                  </select>
                </div>
              </div>
              <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
                <table className="data-table">
                  <thead><tr><th>Stage</th><th>ID</th><th>Tier / License</th><th>Redistribute</th><th>Role &amp; Guardrail</th></tr></thead>
                  <tbody>
                    {filteredSkills.map((s) => (
                      <tr key={s.id}>
                        <td><span className="pill info">{s.stage}</span></td>
                        <td className="mono">
                          <strong>{s.id}</strong>
                          {s.sourceUrl && (
                            <div><a href={s.sourceUrl} target="_blank" rel="noreferrer" className="muted">Source <ExternalLink size={10} /></a></div>
                          )}
                        </td>
                        <td><div>{s.tier}</div><div className="muted">{s.license}</div></td>
                        <td><span className={`pill ${s.redistribute ? 'pass' : 'warn'}`}>{s.redistribute ? 'MIT Own' : 'Ref Only'}</span></td>
                        <td><div>{s.role}</div><div className="muted">Guardrail: {s.guardrail}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {tab === 'cfp' && (
          <>
            <section className="card">
              <div className="card-head">
                <h2 className="card-title"><CalendarClock size={15} /> Conference, Journal &amp; Fallback Cascade — {selectedVenue.name}</h2>
                <div className="row-actions">
                  <select className="select" aria-label="Primary venue for fallback" value={selectedVenue.id} onChange={(e) => setSelectedVenueId(e.target.value)}>
                    {allVenues.map((v) => <option key={v.id} value={v.id}>{v.id} — {v.tier}</option>)}
                  </select>
                  <button type="button" className="btn small primary" onClick={() => downloadText(buildIcsCalendar([selectedVenue, ...fallbackVenues]), 'scholarops-cfp.ics', 'text/calendar')}>
                    <Download size={12} /> Export .ics
                  </button>
                </div>
              </div>
              <svg viewBox="0 0 820 180" width="100%" style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: 8, display: 'block' }} role="img" aria-label="Primary venue to 30-90 day fallback venue cascade">
                <g>
                  <rect x="24" y="64" width="180" height="52" rx="9" fill="var(--accent)" />
                  <text x="114" y="87" textAnchor="middle" fill="var(--accent-contrast)" fontSize="12" fontWeight="800">{selectedVenue.id.toUpperCase()}</text>
                  <text x="114" y="105" textAnchor="middle" fill="var(--accent-contrast)" fontSize="10">{selectedVenue.tier} · {monthLabel(selectedVenue.typicalDeadlineMonth)}</text>
                </g>
                {fallbackVenues.slice(0, 4).map((fb, idx) => {
                  const fy = 26 + idx * 38;
                  return (
                    <g key={fb.id} style={{ cursor: 'pointer' }} onClick={() => setSelectedVenueId(fb.id)}>
                      <path d={`M 204 90 C 270 90, 270 ${fy}, 332 ${fy}`} fill="none" stroke="var(--accent)" strokeWidth="2" strokeDasharray="4 3" />
                      <rect x="332" y={fy - 15} width="460" height="30" rx="7" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
                      <text x="346" y={fy + 4} fill="var(--text)" fontSize="11" fontWeight="700">{`#${idx + 1} ${fb.id}`}</text>
                      <text x="468" y={fy + 4} fill="var(--muted)" fontSize="10.5">{fb.name.slice(0, 36)}</text>
                      <text x="778" y={fy + 4} textAnchor="end" fill="var(--accent)" fontSize="10.5" fontWeight="700">{monthLabel(fb.typicalDeadlineMonth)} · score {fb.similarityScore}</text>
                    </g>
                  );
                })}
              </svg>
              <p className="muted" style={{ marginBottom: 0 }}>Click any fallback node to re-center the cascade. Always verify exact current-year AoE deadlines on the official CFP page.</p>
            </section>

            <section className="grid-side">
              <div className="card">
                <div className="card-head">
                  <h2 className="card-title">Venue Catalog ({filteredVenues.length})</h2>
                  <select className="select" aria-label="Filter venue domain" value={domainFilter} onChange={(e) => setDomainFilter(e.target.value as typeof domainFilter)}>
                    <option value="all">All Domains</option>
                    <option value="cs">CS / AI / Systems</option>
                    <option value="climate">Climate / Earth</option>
                    <option value="hardware">Hardware / IoT</option>
                    <option value="interdisciplinary">Interdisciplinary / Software</option>
                  </select>
                </div>
                <div className="table-wrap" style={{ maxHeight: 340, overflowY: 'auto' }}>
                  <table className="data-table">
                    <thead><tr><th>ID</th><th>Venue</th><th>Tier</th><th>Window</th><th>APC</th></tr></thead>
                    <tbody>
                      {filteredVenues.map((v) => (
                        <tr key={v.id} style={{ cursor: 'pointer', background: v.id === selectedVenue.id ? 'var(--accent-soft)' : undefined }} onClick={() => setSelectedVenueId(v.id)}>
                          <td className="mono"><strong>{v.id}</strong></td>
                          <td>{v.name}</td>
                          <td><span className="pill info">{v.tier}</span></td>
                          <td>{monthLabel(v.typicalDeadlineMonth)}</td>
                          <td className="muted">{v.apcModel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <h2 className="card-title" style={{ marginBottom: 8 }}>Add Custom Venue</h2>
                  <div className="row-actions">
                    <input className="input" style={{ flex: 1 }} placeholder="Workshop / Journal name..." value={customVenueName} onChange={(e) => setCustomVenueName(e.target.value)} />
                    <input className="input" type="number" min={1} max={12} style={{ width: 64 }} value={customVenueMonth} onChange={(e) => setCustomVenueMonth(e.target.value)} aria-label="Typical deadline month" />
                    <button type="button" className="btn small primary" onClick={addCustomVenue}><Plus size={12} /> Add</button>
                  </div>
                </div>
                <div>
                  <h2 className="card-title" style={{ marginBottom: 6 }}>Import ccf-deadlines / ai-deadlines YAML</h2>
                  <textarea className="textarea" style={{ minHeight: 110 }} placeholder={'- title: KDD\n  description: ACM SIGKDD\n  sub: DM\n  confs:\n    - year: 2026\n      timeline:\n        - deadline: "2026-02-10 23:59:59"'} value={importYamlText} onChange={(e) => setImportYamlText(e.target.value)} />
                  <div className="row-actions" style={{ marginTop: 8 }}>
                    <button type="button" className="btn small" onClick={handleImportYaml}>Import Feed</button>
                    {importMsg && <span className="muted">{importMsg}</span>}
                  </div>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-head">
                <h2 className="card-title">Predatory Journal, APC &amp; Transfer-Desk Screener</h2>
                <span className={`pill ${predatoryReport.verdict === 'SAFE' ? 'pass' : predatoryReport.verdict === 'VERIFY' ? 'warn' : 'fail'}`}>
                  {predatoryReport.verdict} · Risk {predatoryReport.score}/100
                </span>
              </div>
              <div className="grid-side">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="grid-2">
                    <label className="muted">Promised Review Days
                      <input className="input" type="number" min={0} style={{ width: '100%', marginTop: 4 }} value={predatoryInput.promisedDays} onChange={(e) => setPredatoryInput((p) => ({ ...p, promisedDays: Number(e.target.value) || 0 }))} />
                    </label>
                    <label className="muted">OA APC (USD)
                      <input className="input" type="number" min={0} style={{ width: '100%', marginTop: 4 }} value={predatoryInput.apcUsd} onChange={(e) => setPredatoryInput((p) => ({ ...p, apcUsd: Number(e.target.value) || 0 }))} />
                    </label>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <label className="muted"><input type="checkbox" checked={predatoryInput.coldInviteEmail} onChange={(e) => setPredatoryInput((p) => ({ ...p, coldInviteEmail: e.target.checked }))} /> Cold-call invite email</label>
                    <label className="muted"><input type="checkbox" checked={predatoryInput.usesFakeMetric} onChange={(e) => setPredatoryInput((p) => ({ ...p, usesFakeMetric: e.target.checked }))} /> Fake IF / ICV metric</label>
                    <label className="muted"><input type="checkbox" checked={predatoryInput.hasWithdrawalFee} onChange={(e) => setPredatoryInput((p) => ({ ...p, hasWithdrawalFee: e.target.checked }))} /> Withdrawal / retraction fee</label>
                    <label className="muted"><input type="checkbox" checked={!predatoryInput.verifiedIndexing} onChange={(e) => setPredatoryInput((p) => ({ ...p, verifiedIndexing: !e.target.checked }))} /> Unverified DOAJ/COPE/Scopus</label>
                    <label className="muted"><input type="checkbox" checked={!predatoryInput.waiverAvailable} onChange={(e) => setPredatoryInput((p) => ({ ...p, waiverAvailable: !e.target.checked }))} /> No APC waiver</label>
                    <label className="muted"><input type="checkbox" checked={predatoryInput.scopeMismatch} onChange={(e) => setPredatoryInput((p) => ({ ...p, scopeMismatch: e.target.checked }))} /> Overly broad scope</label>
                  </div>
                  {predatoryReport.flags.length === 0 ? (
                    <div className="issue-item pass"><div className="issue-head">No predatory or APC red flags ticked.</div></div>
                  ) : (
                    <div className="issue-list">
                      {predatoryReport.flags.map((fl) => (
                        <div key={fl.id} className={`issue-item ${fl.severity}`}>
                          <div className="issue-head"><span className={`pill ${fl.severity}`}>{fl.id}</span></div>
                          <div className="issue-body">{fl.message}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ borderLeft: '1px solid var(--border)', paddingLeft: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 6 }}>Independent Verification Checklist</div>
                  <ul className="muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.55, fontSize: 12 }}>
                    {predatoryReport.checklist.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              </div>
            </section>
          </>
        )}

        {tab === 'linter' && (
          <section className="grid-side">
            <div className="card">
              <div className="card-head">
                <h2 className="card-title"><FileWarning size={15} /> Live `.tex` / `.md` Desk-Reject Linter</h2>
                <div className="row-actions">
                  <select className="select" aria-label="Target venue for leak check" value={lintTarget} onChange={(e) => setLintTarget(e.target.value)}>
                    <option value="">No rival check</option>
                    <option value="icml">ICML</option>
                    <option value="neurips">NeurIPS</option>
                    <option value="iclr">ICLR</option>
                    <option value="ieee-tse">IEEE TSE</option>
                    <option value="gmd">GMD</option>
                    <option value="agu-fall">AGU Fall</option>
                  </select>
                  <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <input type="checkbox" checked={lintBlind} onChange={(e) => setLintBlind(e.target.checked)} /> Blind
                  </label>
                  <input ref={texFileRef} type="file" hidden accept=".tex,.md,.txt" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setTexText(await f.text()); }} />
                  <button type="button" className="btn small" onClick={() => texFileRef.current?.click()}><Upload size={12} /> Open</button>
                </div>
              </div>
              <textarea className="textarea" style={{ minHeight: 280 }} value={texText} onChange={(e) => setTexText(e.target.value)} aria-label="Manuscript source" />
            </div>

            <div className="card">
              <div className="card-head">
                <h2 className="card-title">Findings ({lintReport.findings.length})</h2>
                <span className={`pill ${lintReport.verdict.toLowerCase()}`}>{lintReport.verdict} · {lintReport.score}/100</span>
              </div>
              {lintReport.findings.length === 0 ? (
                <div className="issue-item pass"><div className="issue-head">Zero desk-reject defects detected across all 12 deterministic checks.</div></div>
              ) : (
                <div className="issue-list">
                  {lintReport.findings.map((f, i) => (
                    <div key={i} className={`issue-item ${f.severity}`}>
                      <div className="issue-head">
                        <span><span className={`pill ${f.severity}`}>{f.ruleId}</span> Line {f.line}</span>
                      </div>
                      <div className="issue-body">{f.message}</div>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 4 }}>arXiv Bundle &amp; Double-Blind Code Checklist</div>
                <ul className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.5 }}>
                  <li>Include compiled <code>.bbl</code> alongside <code>.bib</code> so arXiv renders citations cleanly.</li>
                  <li>Strip <code>.git</code>, <code>.aux</code>, <code>.log</code>, <code>.out</code>, and <code>.synctex.gz</code> (run <code>scholarops arxiv-check .</code>).</li>
                  <li>Ban URL shorteners in double-blind review; use anonymous snapshots or supplementary zip.</li>
                  <li>Avoid empty &quot;code coming soon&quot; repos — link GitHub to a permanent <strong>Zenodo DOI</strong> on acceptance.</li>
                </ul>
              </div>
            </div>
          </section>
        )}

        {tab === 'kit' && (
          <>
            <div className="row-actions" style={{ marginBottom: 4 }}>
              <button type="button" className={`btn small ${kitSubTab === 'submission' ? 'primary' : ''}`} onClick={() => setKitSubTab('submission')}>Submission &amp; Green-OA</button>
              <button type="button" className={`btn small ${kitSubTab === 'rebuttal' ? 'primary' : ''}`} onClick={() => setKitSubTab('rebuttal')}>Rebuttal &amp; Editor Letters</button>
              <button type="button" className={`btn small ${kitSubTab === 'poster' ? 'primary' : ''}`} onClick={() => setKitSubTab('poster')}>Poster, Camera-Ready &amp; Travel</button>
            </div>

            {kitSubTab === 'submission' && (
              <section className="grid-side">
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <h2 className="card-title"><ClipboardCheck size={15} /> CRediT, Cover Letter &amp; Disclosures</h2>
                    <div className="row-actions">
                      <select className="select" aria-label="Mandatory checklist" value={checklistType} onChange={(e) => setChecklistType(e.target.value as typeof checklistType)}>
                        <option value="NeurIPS-ICML">NeurIPS/ICML</option>
                        <option value="PRISMA">PRISMA</option>
                        <option value="CONSORT">CONSORT</option>
                        <option value="STROBE">STROBE</option>
                        <option value="ACM-Artifact">ACM Artifact</option>
                      </select>
                      <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <input type="checkbox" checked={usesAiAssist} onChange={(e) => setUsesAiAssist(e.target.checked)} /> AI used
                      </label>
                    </div>
                  </div>
                  <div className="row-actions">
                    <input className="input" placeholder="Add co-author name..." value={newAuthorName} onChange={(e) => setNewAuthorName(e.target.value)} />
                    <button type="button" className="btn small" onClick={() => {
                      const n = newAuthorName.trim();
                      if (!n) return;
                      setAuthors((prev) => [...prev, { name: n, roles: ['Writing – review & editing'] }]);
                      setNewAuthorName('');
                    }}><Plus size={12} /> Author</button>
                  </div>
                  {authors.map((a, idx) => (
                    <div key={`${a.name}-${idx}`} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 8 }}>
                      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 6 }}>{a.name}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {CREDIT_ROLES.map((r) => (
                          <button key={r} type="button" className={`role-chip ${a.roles.includes(r) ? 'on' : ''}`} onClick={() => toggleRole(idx, r)}>{r}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                  <textarea className="textarea" style={{ minHeight: 68 }} value={coverContribution} onChange={(e) => setCoverContribution(e.target.value)} aria-label="Key contribution summary" />
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <strong style={{ fontSize: 12.5 }}>Generated Packet</strong>
                    <button type="button" className="btn small primary" onClick={() => copyText('kit', `${coverText}\n\n${creditText}\n\n${disclosureText}`)}>
                      {copiedKey === 'kit' ? <Check size={12} /> : <Copy size={12} />} {copiedKey === 'kit' ? 'Copied' : 'Copy Full Packet'}
                    </button>
                  </div>
                  <pre className="code-pre" style={{ maxHeight: 200 }}>{`${coverText}\n\nCRediT: ${creditText}\n\n${disclosureText}`}</pre>
                </div>

                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <h2 className="card-title" style={{ marginBottom: 0 }}>Preprint, Green-OA &amp; Embargo Matrix</h2>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>Version</th><th>Rule &amp; Where</th><th>Caution</th></tr></thead>
                      <tbody>
                        {GREEN_OA_POLICY_MATRIX.map((row) => (
                          <tr key={row.version}>
                            <td><strong>{row.version}</strong></td>
                            <td><div>{row.typicalRule}</div><div className="muted">{row.where}</div></td>
                            <td className="muted">{row.caution}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="issue-item" style={{ borderLeftColor: 'var(--accent)' }}>
                    <div className="issue-head">Early Authorship Lock &amp; ORCID</div>
                    <div className="issue-body">Lock co-first order, CRediT roles, verified ORCID iDs, and IRB/ethics approval numbers in writing before drafting begins.</div>
                  </div>
                  <div className="issue-item pass">
                    <div className="issue-head">Permanent Archiving (GitHub → Zenodo DOI)</div>
                    <div className="issue-body">Connect your GitHub repository to Zenodo before camera-ready release so code and supplementary tables stay citable even if usernames or repos change.</div>
                  </div>
                </div>
              </section>
            )}

            {kitSubTab === 'rebuttal' && (
              <section className="grid-side">
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <h2 className="card-title">Rebuttal Defensive-Tone Linter</h2>
                    <span className={`pill ${rebuttalReport.verdict.toLowerCase()}`}>{rebuttalReport.verdict} · {rebuttalReport.score}/100</span>
                  </div>
                  <div className="row-actions">
                    <button type="button" className="btn small" onClick={() => setRebuttalText(SAMPLE_FLAWED_REBUTTAL)}>Flawed Sample</button>
                    <button type="button" className="btn small" onClick={() => setRebuttalText(SAMPLE_CLEAN_REBUTTAL)}>Clean Sample</button>
                    <button type="button" className="btn small" onClick={() => setRebuttalText((t) => `${t}\n\n${REBUTTAL_TEMPLATES.concede}`)}>+ Concede</button>
                    <button type="button" className="btn small" onClick={() => setRebuttalText((t) => `${t}\n\n${REBUTTAL_TEMPLATES.defer}`)}>+ Deferral</button>
                    <button type="button" className="btn small" onClick={() => setRebuttalText((t) => `${t}\n\n${REBUTTAL_TEMPLATES.pushback}`)}>+ Push-Back</button>
                  </div>
                  <textarea className="textarea" style={{ minHeight: 165 }} value={rebuttalText} onChange={(e) => setRebuttalText(e.target.value)} aria-label="Rebuttal response draft" />
                  <div className="row-actions muted" style={{ fontSize: 12 }}>
                    <span>Summary block: <strong>{rebuttalReport.hasSummaryBlock ? 'YES' : 'MISSING'}</strong></span>
                    <span>Page/line refs: <strong>{rebuttalReport.hasLineRefs ? 'YES' : 'MISSING'}</strong></span>
                  </div>
                  {rebuttalReport.findings.length === 0 && rebuttalReport.hasSummaryBlock && rebuttalReport.hasLineRefs ? (
                    <div className="issue-item pass"><div className="issue-head">Diplomatic tone, summary block, and page/line references look solid.</div></div>
                  ) : (
                    <div className="issue-list">
                      {rebuttalReport.findings.map((rf, idx) => (
                        <div key={`${rf.line}-${idx}`} className={`issue-item ${rf.severity}`}>
                          <div className="issue-head"><span>Line {rf.line}: &quot;{rf.phrase}&quot;</span><span className={`pill ${rf.severity}`}>{rf.severity.toUpperCase()}</span></div>
                          <div className="issue-body">Try: {rf.suggestion}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <h2 className="card-title">Editorial Letter Generator</h2>
                    <button type="button" className="btn small primary" onClick={() => copyText('letter', editorialLetter)}>
                      {copiedKey === 'letter' ? <Check size={12} /> : <Copy size={12} />} {copiedKey === 'letter' ? 'Copied' : 'Copy Letter'}
                    </button>
                  </div>
                  <div className="grid-3">
                    <label className="muted">Letter Type
                      <select className="select" style={{ width: '100%', marginTop: 4 }} value={letterKind} onChange={(e) => setLetterKind(e.target.value as EditorialLetterKind)}>
                        <option value="status-inquiry">Status Inquiry</option>
                        <option value="soft-deadline">Soft Deadline</option>
                        <option value="formal-withdrawal">Formal Withdrawal</option>
                        <option value="transfer-decline">Transfer Decline</option>
                      </select>
                    </label>
                    <label className="muted">Manuscript ID
                      <input className="input" style={{ width: '100%', marginTop: 4 }} value={letterMsId} onChange={(e) => setLetterMsId(e.target.value)} />
                    </label>
                    <label className="muted">Months Waiting
                      <input className="input" type="number" min={1} style={{ width: '100%', marginTop: 4 }} value={letterMonths} onChange={(e) => setLetterMonths(Number(e.target.value) || 1)} />
                    </label>
                  </div>
                  {letterKind === 'formal-withdrawal' && (
                    <div className="issue-item fail">
                      <div className="issue-head">Golden Rule: Never dual-submit before written withdrawal confirmation.</div>
                    </div>
                  )}
                  <pre className="code-pre" style={{ maxHeight: 260 }}>{editorialLetter}</pre>
                </div>
              </section>
            )}

            {kitSubTab === 'poster' && (
              <section className="grid-side">
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <h2 className="card-title">#BetterPoster &amp; Stand Preflight</h2>
                    <span className={`pill ${posterReport.verdict.toLowerCase()}`}>{posterReport.verdict} · {posterReport.score}%</span>
                  </div>
                  <div className="grid-3">
                    <label className="muted">Words
                      <input className="input" type="number" style={{ width: '100%', marginTop: 4 }} value={poster.wordCount} onChange={(e) => setPoster((p) => ({ ...p, wordCount: Number(e.target.value) || 0 }))} />
                    </label>
                    <label className="muted">Title (pt)
                      <input className="input" type="number" style={{ width: '100%', marginTop: 4 }} value={poster.titlePt} onChange={(e) => setPoster((p) => ({ ...p, titlePt: Number(e.target.value) || 0 }))} />
                    </label>
                    <label className="muted">Body (pt)
                      <input className="input" type="number" style={{ width: '100%', marginTop: 4 }} value={poster.bodyPt} onChange={(e) => setPoster((p) => ({ ...p, bodyPt: Number(e.target.value) || 0 }))} />
                    </label>
                  </div>
                  <div className="row-actions">
                    <label className="muted"><input type="checkbox" checked={poster.hasQrCode} onChange={(e) => setPoster((p) => ({ ...p, hasQrCode: e.target.checked }))} /> QR Code</label>
                    <label className="muted"><input type="checkbox" checked={!poster.hasAbstractWall} onChange={(e) => setPoster((p) => ({ ...p, hasAbstractWall: !e.target.checked }))} /> No Abstract Wall</label>
                    <label className="muted"><input type="checkbox" checked={poster.hasNumberedFlow} onChange={(e) => setPoster((p) => ({ ...p, hasNumberedFlow: e.target.checked }))} /> 1-2-3 Flow</label>
                    <label className="muted"><input type="checkbox" checked={poster.hasOfflineDemo} onChange={(e) => setPoster((p) => ({ ...p, hasOfflineDemo: e.target.checked }))} /> Offline Demo</label>
                    <label className="muted"><input type="checkbox" checked={poster.hasPowerPlan} onChange={(e) => setPoster((p) => ({ ...p, hasPowerPlan: e.target.checked }))} /> Power &amp; Stickers</label>
                  </div>
                  <div className="issue-list">
                    {posterReport.checks.map((c) => (
                      <div key={c.label} className={`issue-item ${c.ok ? 'pass' : 'warn'}`} style={{ padding: '6px 10px' }}>
                        <div className="issue-head"><span>{c.label}</span><span className={`pill ${c.ok ? 'pass' : 'warn'}`}>{c.ok ? 'OK' : 'FIX'}</span></div>
                        {!c.ok && <div className="muted">{c.tip}</div>}
                      </div>
                    ))}
                  </div>
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                    <div className="card-head" style={{ marginBottom: 6 }}>
                      <strong style={{ fontSize: 12.5 }}>Booth / Elevator Pitch Timer</strong>
                      <div className="row-actions">
                        {([30, 60, 180] as const).map((sec) => (
                          <button key={sec} type="button" className={`btn small ${pitchGoalSec === sec ? 'primary' : ''}`} onClick={() => { setPitchGoalSec(sec); setPitchElapsed(0); setPitchRunning(false); }}>{sec}s</button>
                        ))}
                      </div>
                    </div>
                    <div className="row-actions">
                      <span className={`mono ${pitchElapsed > pitchGoalSec ? 'pill fail' : 'pill info'}`} style={{ fontSize: 14, padding: '4px 10px' }}>
                        {pitchElapsed}s / {pitchGoalSec}s
                      </span>
                      <button type="button" className="btn small" onClick={() => setPitchRunning((r) => !r)}>
                        {pitchRunning ? <Pause size={12} /> : <Play size={12} />} {pitchRunning ? 'Pause' : 'Start'}
                      </button>
                      <button type="button" className="btn small" onClick={() => { setPitchElapsed(0); setPitchRunning(false); }}>
                        <RotateCcw size={12} /> Reset
                      </button>
                    </div>
                  </div>
                </div>

                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <h2 className="card-title" style={{ marginBottom: 6 }}>Camera-Ready Scope-of-Changes Guardrail</h2>
                    <div className="issue-item pass" style={{ marginBottom: 8 }}>
                      <div className="issue-head">Safe Edits</div>
                      <ul className="muted" style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12 }}>
                        {CAMERA_READY_GUARDRAIL.safe.map((s) => <li key={s}>{s}</li>)}
                      </ul>
                    </div>
                    <div className="issue-item fail">
                      <div className="issue-head">Forbidden Without Chair / Editor Approval</div>
                      <ul className="muted" style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12 }}>
                        {CAMERA_READY_GUARDRAIL.forbiddenWithoutChair.map((s) => <li key={s}>{s}</li>)}
                      </ul>
                    </div>
                  </div>

                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                    <div className="card-head" style={{ marginBottom: 6 }}>
                      <h2 className="card-title">Travel-Grant Funding Stack</h2>
                      <span className={`pill ${travelReport.verdict.toLowerCase()}`}>{travelReport.verdict} · {travelReport.readyCount}/{travelReport.total}</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
                      <label className="muted"><input type="checkbox" checked={travelState.checkedEarlyDeadline} onChange={(e) => setTravelState((s) => ({ ...s, checkedEarlyDeadline: e.target.checked }))} /> Checked early travel-grant deadlines (2–4 mo pre-acceptance)</label>
                      <label className="muted"><input type="checkbox" checked={travelState.piLabGrant} onChange={(e) => setTravelState((s) => ({ ...s, piLabGrant: e.target.checked }))} /> PI / Lab grant travel line or fee waiver</label>
                      <label className="muted"><input type="checkbox" checked={travelState.deptGradAward} onChange={(e) => setTravelState((s) => ({ ...s, deptGradAward: e.target.checked }))} /> Department / Grad School student travel award</label>
                      <label className="muted"><input type="checkbox" checked={travelState.societyTravelGrant} onChange={(e) => setTravelState((s) => ({ ...s, societyTravelGrant: e.target.checked }))} /> Society / Conference student travel grant</label>
                      <label className="muted"><input type="checkbox" checked={travelState.diversityFellowship} onChange={(e) => setTravelState((s) => ({ ...s, diversityFellowship: e.target.checked }))} /> Regional / Diversity travel fellowship</label>
                      <label className="muted"><input type="checkbox" checked={travelState.hasItemizedBudget} onChange={(e) => setTravelState((s) => ({ ...s, hasItemizedBudget: e.target.checked }))} /> Itemized budget (reg, flight, hotel, poster)</label>
                      <label className="muted"><input type="checkbox" checked={travelState.hasPiSupportLetter} onChange={(e) => setTravelState((s) => ({ ...s, hasPiSupportLetter: e.target.checked }))} /> Acceptance proof + PI support letter + impact blurb</label>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </>
        )}

        {tab === 'preflight' && (
          <>
            <section className="card">
              <div className="card-head">
                <h2 className="card-title"><Terminal size={15} /> Zero-AI Deterministic Preflight Suite (8/8 Tools)</h2>
                <button type="button" className="btn small" onClick={() => copyText('gate', 'node scholarops/bin/scholarops.mjs gate . --target icml --blind --out scorecard.md')}>
                  {copiedKey === 'gate' ? <Check size={12} /> : <Copy size={12} />} {copiedKey === 'gate' ? 'Copied' : 'Copy gate CLI'}
                </button>
              </div>
              <div className="grid-2">
                {ZERO_AI_TOOLS.map((t) => (
                  <div key={t.id} className="issue-item" style={{ borderLeftColor: 'var(--accent)' }}>
                    <div className="issue-head">
                      <span><strong>{t.name}</strong> <span className="pill info">{t.stage}</span></span>
                      {t.liveUrl && (
                        <a href={t.liveUrl} target="_blank" rel="noreferrer" className="btn small">Open App <ExternalLink size={11} /></a>
                      )}
                    </div>
                    <div className="muted" style={{ margin: '4px 0 6px' }}>{t.purpose}</div>
                    <pre className="code-pre" style={{ padding: '6px 8px', fontSize: 11 }}>{t.cliCmd}</pre>
                  </div>
                ))}
              </div>
            </section>

            <section className="grid-side">
              <div className="card">
                <div className="card-head"><h2 className="card-title">ScholarOps CLI Commands</h2></div>
                <pre className="code-pre">{`# Inspect all 46 attributed skills & tools
node bin/scholarops.mjs skills status
node bin/scholarops.mjs skills check-updates
node bin/scholarops.mjs skills backup

# CFP fallback cascade + community YAML import + .ics
node bin/scholarops.mjs cfp --similar neurips --window-days 90 --ics cfp.ics
node bin/scholarops.mjs cfp --import ccf-deadlines.yml

# Unified hard PASS/FAIL gate scorecard (includes arxiv-check for .tex)
node bin/scholarops.mjs gate ./paper-dir --target icml --blind --out scorecard.md

# Reddit-audited v1.1 guardrails: predatory check, arXiv bundle, rebuttal tone
node bin/scholarops.mjs vet-venue --days 7 --withdrawal-fee --fake-metric
node bin/scholarops.mjs arxiv-check ./paper-dir --fail-on fail
node bin/scholarops.mjs lint-rebuttal response.md --fail-on fail

# Portfolio Radar (scan local repos for paper readiness)
node bin/scholarops.mjs scan-projects`}</pre>
              </div>
              <div className="card">
                <div className="card-head"><h2 className="card-title">Portfolio Radar Highlights (100% Ready)</h2></div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Repo</th><th>Score</th><th>Recommended Tracks</th></tr></thead>
                    <tbody>
                      {SAMPLE_PORTFOLIO.map((r) => (
                        <tr key={r.name}>
                          <td className="mono"><strong>{r.name}</strong></td>
                          <td><span className="pill pass">{r.readiness}%</span></td>
                          <td className="muted">{r.recommendedTracks.join(', ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="footer-note">
        ScholarOps v1.1.0 · 100% Zero-AI, offline-first A-to-Z research, journal &amp; conference hub · MIT License (upstream skills referenced with attribution in CREDITS.md)
      </footer>
    </div>
  );
}
