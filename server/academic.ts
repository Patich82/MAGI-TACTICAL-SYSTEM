import crypto from 'crypto';
import type { VerifiedPaper } from '../src/types/magi.ts';

function formatAuthorsApa7(authors: string[]): string {
  const clean = authors.map((a) => a.trim()).filter(Boolean);
  if (clean.length === 0) return 'Unknown Author';

  const formatSingle = (fullName: string): string => {
    if (fullName.includes(',')) {
      const [last, rest] = fullName.split(',').map((s) => s.trim());
      if (!rest) return last;
      const initials = rest
        .split(/\s+/)
        .filter(Boolean)
        .map((p) => `${p[0].toUpperCase()}.`)
        .join(' ');
      return `${last}, ${initials}`;
    }
    const parts = fullName.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0];
    const last = parts[parts.length - 1];
    const initials = parts
      .slice(0, -1)
      .map((p) => `${p[0].toUpperCase()}.`)
      .join(' ');
    return `${last}, ${initials}`;
  };

  const formatted = clean.map(formatSingle);
  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) return `${formatted[0]}, & ${formatted[1]}`;
  if (formatted.length <= 20) {
    return `${formatted.slice(0, -1).join(', ')}, & ${formatted[formatted.length - 1]}`;
  }
  return `${formatted.slice(0, 19).join(', ')}, ... ${formatted[formatted.length - 1]}`;
}

export function buildApa7Citation(paper: {
  authors: string[];
  year: number | null;
  title: string;
  venue: string;
  doi: string | null;
  url: string | null;
}): string {
  const authorStr = formatAuthorsApa7(paper.authors);
  const yearStr = paper.year ? `(${paper.year})` : '(n.d.)';
  const cleanTitle = paper.title.replace(/\.+$/, '').trim();
  const venueStr = paper.venue ? ` ${paper.venue.replace(/\.+$/, '').trim()}.` : '';
  const doiStr = paper.doi
    ? ` https://doi.org/${paper.doi.replace(/^https?:\/\/doi\.org\//i, '')}`
    : paper.url && paper.url.startsWith('https://')
      ? ` ${paper.url}`
      : '';
  return `${authorStr} ${yearStr}. ${cleanTitle}.${venueStr}${doiStr}`.trim();
}

function sanitizeQuery(raw: string): string {
  return raw
    .replace(/[^\w\s\-.:/()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

interface CrossRefItem {
  DOI?: string;
  title?: string[];
  author?: Array<{ given?: string; family?: string; name?: string }>;
  published?: { 'date-parts'?: number[][] };
  'published-print'?: { 'date-parts'?: number[][] };
  'published-online'?: { 'date-parts'?: number[][] };
  created?: { 'date-parts'?: number[][] };
  'container-title'?: string[];
  URL?: string;
  'is-referenced-by-count'?: number;
  abstract?: string;
}

async function fetchWithTimeoutAndRateLimit(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 9000,
  retries = 1
): Promise<Response | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal, headers });
      if (res.status === 429 && attempt < retries) {
        const retryAfterSec = Number(res.headers.get('retry-after')) || 1;
        await new Promise((r) => setTimeout(r, Math.min(retryAfterSec * 1000, 2500)));
        continue;
      }
      return res;
    } catch {
      if (attempt === retries) return null;
      await new Promise((r) => setTimeout(r, 500));
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  delayMs: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx], idx);
      if (delayMs > 0 && nextIndex < items.length) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  });
  await Promise.all(runners);
  return results;
}

export async function searchCrossRef(query: string, limit = 5): Promise<VerifiedPaper[]> {
  const clean = sanitizeQuery(query);
  if (!clean) return [];

  const url = new URL('https://api.crossref.org/works');
  url.searchParams.set('query', clean);
  url.searchParams.set('rows', String(Math.min(Math.max(limit, 1), 10)));
  url.searchParams.set('sort', 'relevance');

  try {
    const res = await fetchWithTimeoutAndRateLimit(url.toString(), {
      Accept: 'application/json',
      'User-Agent': 'MAGI-Tactical-System/1.0 (mailto:research@magi-system.local)',
    });
    if (!res || !res.ok) return [];
    const data = (await res.json()) as { message?: { items?: CrossRefItem[] } };
    const items = data.message?.items ?? [];

    return items
      .filter((item) => item.title && item.title[0])
      .map((item) => {
        const title = item.title![0].replace(/\s+/g, ' ').trim();
        const authors = (item.author ?? [])
          .map((a) => {
            if (a.family && a.given) return `${a.family}, ${a.given}`;
            if (a.family) return a.family;
            return a.name ?? '';
          })
          .filter(Boolean)
          .slice(0, 8);

        const dateParts =
          item.published?.['date-parts']?.[0] ??
          item['published-print']?.['date-parts']?.[0] ??
          item['published-online']?.['date-parts']?.[0] ??
          item.created?.['date-parts']?.[0];
        const year = dateParts && typeof dateParts[0] === 'number' ? dateParts[0] : null;
        const venue = item['container-title']?.[0]?.trim() || 'CrossRef Indexed Publication';
        const doi = item.DOI ? item.DOI.trim() : null;
        const safeUrl = doi
          ? `https://doi.org/${doi}`
          : item.URL && item.URL.startsWith('https://')
            ? item.URL
            : null;
        const abstractSnippet = item.abstract
          ? item.abstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260)
          : undefined;

        const paper: VerifiedPaper = {
          id: `cr_${crypto.createHash('sha1').update(doi || title).digest('hex').slice(0, 10)}`,
          title,
          authors: authors.length > 0 ? authors : ['CrossRef Contributor'],
          year,
          venue,
          doi,
          url: safeUrl,
          source: 'CrossRef',
          citationCount:
            typeof item['is-referenced-by-count'] === 'number'
              ? item['is-referenced-by-count']
              : undefined,
          abstractSnippet,
          apa7: '',
        };
        paper.apa7 = buildApa7Citation(paper);
        return paper;
      });
  } catch {
    return [];
  }
}

interface SemanticScholarPaper {
  paperId?: string;
  title?: string;
  authors?: Array<{ name?: string }>;
  year?: number | null;
  venue?: string;
  externalIds?: { DOI?: string };
  url?: string;
  citationCount?: number;
  abstract?: string | null;
}

export async function searchSemanticScholar(
  query: string,
  limit = 5
): Promise<VerifiedPaper[]> {
  const clean = sanitizeQuery(query);
  if (!clean) return [];

  const url = new URL('https://api.semanticscholar.org/graph/v1/paper/search');
  url.searchParams.set('query', clean);
  url.searchParams.set('limit', String(Math.min(Math.max(limit, 1), 10)));
  url.searchParams.set('fields', 'title,authors,year,venue,externalIds,url,citationCount,abstract');

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'MAGI-Tactical-System/1.0',
  };
  if (process.env.SEMANTIC_SCHOLAR_API_KEY) {
    headers['x-api-key'] = process.env.SEMANTIC_SCHOLAR_API_KEY;
  }

  try {
    const res = await fetchWithTimeoutAndRateLimit(url.toString(), headers);
    if (!res || !res.ok) return [];
    const data = (await res.json()) as { data?: SemanticScholarPaper[] };
    const items = data.data ?? [];

    return items
      .filter((item) => item.title)
      .map((item) => {
        const title = item.title!.replace(/\s+/g, ' ').trim();
        const authors = (item.authors ?? [])
          .map((a) => a.name?.trim() || '')
          .filter(Boolean)
          .slice(0, 8);
        const year = typeof item.year === 'number' ? item.year : null;
        const venue = item.venue?.trim() || 'Semantic Scholar Indexed Publication';
        const doi = item.externalIds?.DOI?.trim() || null;
        const safeUrl = doi
          ? `https://doi.org/${doi}`
          : item.url && item.url.startsWith('https://')
            ? item.url
            : null;
        const abstractSnippet = item.abstract
          ? item.abstract.replace(/\s+/g, ' ').trim().slice(0, 260)
          : undefined;

        const paper: VerifiedPaper = {
          id: `ss_${crypto.createHash('sha1').update(doi || item.paperId || title).digest('hex').slice(0, 10)}`,
          title,
          authors: authors.length > 0 ? authors : ['Indexed Author'],
          year,
          venue,
          doi,
          url: safeUrl,
          source: 'Semantic Scholar',
          citationCount: typeof item.citationCount === 'number' ? item.citationCount : undefined,
          abstractSnippet,
          apa7: '',
        };
        paper.apa7 = buildApa7Citation(paper);
        return paper;
      });
  } catch {
    return [];
  }
}

export async function searchAcademicEvidence(
  queries: string[],
  maxTotal = 8
): Promise<VerifiedPaper[]> {
  const uniqueQueries = Array.from(
    new Set(queries.map(sanitizeQuery).filter((q) => q.length >= 3))
  ).slice(0, 3);

  if (uniqueQueries.length === 0) return [];

  const results = await Promise.all(
    uniqueQueries.flatMap((q) => [searchCrossRef(q, 4), searchSemanticScholar(q, 4)])
  );

  const seenKeys = new Set<string>();
  const merged: VerifiedPaper[] = [];

  for (const list of results) {
    for (const paper of list) {
      const key = paper.doi
        ? `doi:${paper.doi.toLowerCase()}`
        : `title:${paper.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60)}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      merged.push(paper);
    }
  }

  merged.sort((a, b) => {
    const aHasDoi = a.doi ? 1 : 0;
    const bHasDoi = b.doi ? 1 : 0;
    if (aHasDoi !== bHasDoi) return bHasDoi - aHasDoi;
    return (b.citationCount ?? 0) - (a.citationCount ?? 0);
  });

  return merged.slice(0, maxTotal);
}

export function formatVerifiedEvidenceBlock(papers: VerifiedPaper[]): string {
  if (papers.length === 0) {
    return '[VERIFIED_EVIDENCE]\nNO EXTERNAL ACADEMIC PAPERS RETRIEVED FOR THIS QUERY.\n[/VERIFIED_EVIDENCE]';
  }
  const lines = papers.map((p, idx) => {
    const doiPart = p.doi ? `DOI: ${p.doi}` : 'DOI: N/A';
    const citePart =
      typeof p.citationCount === 'number' ? ` | Citations: ${p.citationCount}` : '';
    const snippet = p.abstractSnippet ? `\n  Abstract: ${p.abstractSnippet}` : '';
    return `[EV-${idx + 1}] ${p.apa7}\n  Source: ${p.source} | ${doiPart}${citePart}${snippet}`;
  });
  return `[VERIFIED_EVIDENCE]\n${lines.join('\n\n')}\n[/VERIFIED_EVIDENCE]`;
}

export function normalizeTitleForMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeTokenOverlap(a: string, b: string): number {
  const setA = new Set(normalizeTitleForMatch(a).split(' ').filter((w) => w.length > 2));
  const setB = new Set(normalizeTitleForMatch(b).split(' ').filter((w) => w.length > 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let matches = 0;
  for (const token of setA) {
    if (setB.has(token)) matches++;
  }
  return matches / Math.max(setA.size, setB.size);
}
