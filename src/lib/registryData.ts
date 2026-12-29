import manifestJson from '../../registry/skills-manifest.json';
import venuesJson from '../../registry/venues-starter.json';
import type { PortfolioRepoItem, SkillEntry, VenueEntry } from '../types';

export const SKILLS_REGISTRY: SkillEntry[] = manifestJson.entries as SkillEntry[];
export const STARTER_VENUES: VenueEntry[] = venuesJson.venues as VenueEntry[];

export const ZERO_AI_TOOLS: {
  id: string;
  name: string;
  stage: string;
  liveUrl: string | null;
  cliCmd: string;
  purpose: string;
}[] = [
  { id: 'figpreflight', name: 'FigPreflight', stage: 'F', liveUrl: 'https://zeroneblaize.github.io/figpreflight/', cliCmd: 'PYTHONPATH=figpreflight/cli/src python -m figpreflight.cli check <fig.pdf>', purpose: 'DPI, CMYK/RGB, font embedding, colorblind safety & lossless scrub' },
  { id: 'tableproof', name: 'TableProof', stage: 'F', liveUrl: 'https://zeroneblaize.github.io/tableproof/', cliCmd: 'node tableproof/bin/tableproof.mjs check <paper.tex>', purpose: 'LaTeX table arithmetic sums, bold best-values & p-value audit' },
  { id: 'symbollint', name: 'SymbolLint', stage: 'F', liveUrl: 'https://zeroneblaize.github.io/symbollint/', cliCmd: 'node symbollint/bin/symbollint.mjs check <paper.tex>', purpose: 'Undefined math symbols, collisions & unused acronyms' },
  { id: 'reprogate', name: 'ReproGate', stage: 'D / F', liveUrl: 'https://zeroneblaize.github.io/reprogate/', cliCmd: 'node reprogate/bin/reprogate.mjs audit <dir>', purpose: 'Seeds, splits, dependency pins & artifact reproducibility' },
  { id: 'rebuttalgrid', name: 'RebuttalGrid', stage: 'H', liveUrl: 'https://zeroneblaize.github.io/rebuttalgrid/', cliCmd: 'node rebuttalgrid/bin/rebuttalgrid.mjs audit <v1> <v2> <matrix.json>', purpose: 'Diff-to-comment matrix tracking & rebuttal drift audit' },
  { id: 'paperpack', name: 'PaperPack', stage: 'F / G', liveUrl: 'https://zeroneblaize.github.io/paperpack/', cliCmd: 'node paperpack/bin/paperpack.mjs audit <paper.tex>', purpose: 'Double-blind anonymization scrub & submission checklist' },
  { id: 'qartodlab', name: 'QartodLab', stage: 'D', liveUrl: 'https://zeroneblaize.github.io/qartodlab/', cliCmd: 'node qartodlab/bin/qartodlab.mjs check <sensor.csv> --fail-on fail', purpose: '7 WMO/IOOS QARTOD sensor QC tests & ioos_qc export' },
  { id: 'tamperlint', name: 'TamperLint', stage: 'G / Z', liveUrl: null, cliCmd: 'tamperlint check --staged --fail-on high', purpose: 'Secret, email, host-path & test-tampering scanner' },
];

export const SAMPLE_PORTFOLIO: PortfolioRepoItem[] = [
  { name: 'qartodlab', readiness: 100, hasReadme: true, hasLicense: true, hasTests: true, hasCi: true, recommendedTracks: ['ESSD / GMD', 'AGU / EGU / AMS', 'SoftwareX'] },
  { name: 'figpreflight', readiness: 100, hasReadme: true, hasLicense: true, hasTests: true, hasCi: true, recommendedTracks: ['JOSS (Diamond OA)', 'SoftwareX', 'USENIX / Workshop Demo'] },
  { name: 'pinproof', readiness: 100, hasReadme: true, hasLicense: true, hasTests: true, hasCi: true, recommendedTracks: ['IEEE IoT-J / TIM', 'ACM SenSys / IPSN', 'JOSS'] },
  { name: 'burstproof', readiness: 100, hasReadme: true, hasLicense: true, hasTests: true, hasCi: true, recommendedTracks: ['JOSS (Diamond OA)', 'SoftwareX', 'USENIX / Workshop Demo'] },
  { name: 'composewire', readiness: 100, hasReadme: true, hasLicense: true, hasTests: true, hasCi: true, recommendedTracks: ['JOSS (Diamond OA)', 'SoftwareX', 'USENIX / Workshop Demo'] },
  { name: 'RF-LSTM', readiness: 100, hasReadme: true, hasLicense: true, hasTests: true, hasCi: true, recommendedTracks: ['ESSD / GMD', 'AGU / EGU / AMS', 'SoftwareX'] },
];
