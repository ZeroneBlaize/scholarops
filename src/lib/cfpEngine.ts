import type { VenueDomain, VenueEntry, VenueKind } from '../types';

export function circularMonthDistance(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 12 - diff);
}

export function rankSimilarVenues(
  allVenues: VenueEntry[],
  baseId: string,
  windowDays = 90,
): VenueEntry[] {
  const base = allVenues.find((v) => v.id === baseId);
  if (!base) return [];
  const maxMonths = Math.max(1, Math.ceil(windowDays / 30));

  return allVenues
    .filter((v) => v.id !== base.id)
    .map((v) => {
      const tagOverlap = v.tags.filter((t) => base.tags.includes(t)).length;
      const explicit = base.similarIds.includes(v.id) ? 4 : 0;
      const sameDomain = v.domain === base.domain ? 2 : 0;
      const inWindow =
        typeof base.typicalDeadlineMonth === 'number' && typeof v.typicalDeadlineMonth === 'number'
          ? circularMonthDistance(base.typicalDeadlineMonth, v.typicalDeadlineMonth) <= maxMonths
            ? 2
            : 0
          : v.typicalDeadlineMonth === 'rolling'
            ? 1
            : 0;
      const similarityScore = explicit + tagOverlap * 2 + sameDomain + inWindow;
      return { ...v, similarityScore };
    })
    .filter((v) => (v.similarityScore ?? 0) > 0)
    .sort((a, b) => (b.similarityScore ?? 0) - (a.similarityScore ?? 0));
}

export function parseImportedVenueFeed(rawText: string): VenueEntry[] {
  const raw = rawText.replace(/^\uFEFF/, '').trim();
  if (!raw) return [];

  if (raw.startsWith('[') || raw.startsWith('{')) {
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { venues?: unknown }).venues)
        ? (parsed as { venues: Record<string, unknown>[] }).venues
        : [];
    return (list as Record<string, unknown>[]).map((v, i) => ({
      id: String(v.id ?? v.title ?? `custom-${i + 1}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      name: String(v.name ?? v.title ?? `Custom Venue ${i + 1}`),
      kind: (v.kind as VenueKind) || 'conference',
      domain: (v.domain as VenueDomain) || 'cs',
      tier: String(v.tier ?? 'Imported'),
      typicalDeadlineMonth: typeof v.typicalDeadlineMonth === 'number' ? v.typicalDeadlineMonth : 'rolling',
      typicalNoticeMonth: typeof v.typicalNoticeMonth === 'number' ? v.typicalNoticeMonth : null,
      blindPolicy: (v.blindPolicy as VenueEntry['blindPolicy']) || 'double-blind',
      pageLimit: String(v.pageLimit ?? 'check CFP'),
      apcModel: (v.apcModel as VenueEntry['apcModel']) || 'free',
      tags: Array.isArray(v.tags) ? v.tags.map(String) : ['imported'],
      similarIds: Array.isArray(v.similarIds) ? v.similarIds.map(String) : [],
      cfpNote: v.link
        ? `Verify exact current-year AoE date on official CFP page (${String(v.link)}).`
        : 'Verify exact current-year AoE date on official CFP page.',
    }));
  }

  // Zero-dependency YAML parser supporting both flat ai-deadlines and nested ccfddl/ccf-deadlines
  const items: VenueEntry[] = [];
  let cur: Record<string, string> | null = null;
  const flush = () => {
    if (cur && (cur.title || cur.name)) {
      const id = String(cur.title || cur.name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      const dlMatch = String(cur.deadline || '').match(/(\d{4})-(\d{2})-/);
      const month = dlMatch ? Number(dlMatch[2]) : 'rolling';
      const subRaw = String(cur.sub || cur.domain || 'cs').toLowerCase();
      const domain: VenueDomain = /clim|earth|geo/.test(subRaw) ? 'climate' : /iot|hard|emb|eda/.test(subRaw) ? 'hardware' : 'cs';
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

export function buildIcsCalendar(venues: VenueEntry[], refYear = new Date().getUTCFullYear()): string {
  const nowMonth = new Date().getUTCMonth() + 1;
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
    const year = v.typicalDeadlineMonth < nowMonth ? refYear + 1 : refYear;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${v.id}-${year}@scholarops.local`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${year}${m}15`,
      `SUMMARY:[Verify AoE] ${v.name} (${v.tier})`,
      `DESCRIPTION:${v.kind} | ${v.blindPolicy} | ${v.pageLimit} | ${v.cfpNote}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function monthLabel(m: number | 'rolling'): string {
  if (m === 'rolling') return 'Rolling';
  return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1] ?? `M${m}`;
}
