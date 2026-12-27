import React, { useState } from 'react';
import {
  Search,
  CheckSquare,
  Square,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  XOctagon,
  Copy,
  Check,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  AllowedModel,
  CitationAuditReport,
  CitationTrafficLight,
  GeneratedDocument,
  IngestedDocument,
  VerifiedPaper,
} from '../types/magi';

interface AcademicGroundingPanelProps {
  academicGroundingEnabled: boolean;
  onToggleAcademicGrounding: (enabled: boolean) => void;
  verifiedEvidence: VerifiedPaper[];
  onAddVerifiedPapers: (papers: VerifiedPaper[]) => void;
  onRemoveVerifiedPaper: (id: string) => void;
  documents: IngestedDocument[];
  latestGeneratedDoc: GeneratedDocument | null;
  model: AllowedModel;
  auditPrefillText: string;
  auditPrefillLabel: string;
  onConsumePrefill: () => void;
}

function trafficLightStyles(status: CitationTrafficLight): {
  border: string;
  bg: string;
  text: string;
  label: string;
  icon: React.ReactNode;
} {
  switch (status) {
    case 'VERIFIED':
      return {
        border: 'border-[#5bf794]',
        bg: 'bg-[#5bf794]/10',
        text: 'text-[#5bf794]',
        label: 'VERIFIED // APA 7 OK',
        icon: <ShieldCheck className="w-4 h-4 text-[#5bf794] shrink-0" />,
      };
    case 'PARTIAL':
      return {
        border: 'border-[#ffb703]',
        bg: 'bg-[#ffb703]/10',
        text: 'text-[#ffb703]',
        label: 'PARTIAL // FORMAT WARN',
        icon: <AlertTriangle className="w-4 h-4 text-[#ffb703] shrink-0" />,
      };
    case 'UNVERIFIED':
    default:
      return {
        border: 'border-[#ff1e38]',
        bg: 'bg-[#ff1e38]/12',
        text: 'text-[#ff6b7a]',
        label: 'UNVERIFIED // HALLUCINATION RISK',
        icon: <XOctagon className="w-4 h-4 text-[#ff1e38] shrink-0" />,
      };
  }
}

export const AcademicGroundingPanel: React.FC<AcademicGroundingPanelProps> = ({
  academicGroundingEnabled,
  onToggleAcademicGrounding,
  verifiedEvidence,
  onAddVerifiedPapers,
  onRemoveVerifiedPaper,
  documents,
  latestGeneratedDoc,
  model,
  auditPrefillText,
  auditPrefillLabel,
  onConsumePrefill,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<VerifiedPaper[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [auditText, setAuditText] = useState(auditPrefillText);
  const [auditSourceLabel, setAuditSourceLabel] = useState(auditPrefillLabel || 'MANUAL_TEXT');
  const [auditing, setAuditing] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditReport, setAuditReport] = useState<CitationAuditReport | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  React.useEffect(() => {
    if (auditPrefillText) {
      setAuditText(auditPrefillText);
      setAuditSourceLabel(auditPrefillLabel || 'SELECTED_DOCUMENT');
      onConsumePrefill();
    }
  }, [auditPrefillText, auditPrefillLabel, onConsumePrefill]);

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleLiveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch('/api/academic/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: searchQuery.trim(), limit: 8 }),
      });
      const data = (await res.json()) as { papers?: VerifiedPaper[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Academic search failed.');
      setSearchResults(data.papers ?? []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'CrossRef / Semantic Scholar query failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleRunAudit = async () => {
    if (!auditText.trim()) return;
    setAuditing(true);
    setAuditError(null);
    try {
      const res = await fetch('/api/academic/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: auditText,
          sourceLabel: auditSourceLabel,
          uploadedDocTitles: documents.map((d) => d.filename),
          model,
        }),
      });
      const data = (await res.json()) as { report?: CitationAuditReport; error?: string };
      if (!res.ok || !data.report) {
        throw new Error(data.error || 'Citation audit failed.');
      }
      setAuditReport(data.report);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Citation audit error.');
    } finally {
      setAuditing(false);
    }
  };

  const loadFromDoc = (doc: IngestedDocument) => {
    setAuditText(doc.extractedText);
    setAuditSourceLabel(doc.filename);
  };

  const loadFromGenerated = () => {
    if (!latestGeneratedDoc) return;
    const combined = [
      latestGeneratedDoc.title,
      latestGeneratedDoc.executiveSummary,
      ...latestGeneratedDoc.sections.map((s) => `${s.heading}\n${s.body}`),
      'References:',
      ...latestGeneratedDoc.referencesApa7,
    ].join('\n\n');
    setAuditText(combined);
    setAuditSourceLabel(latestGeneratedDoc.title);
  };

  const pinnedIds = new Set(verifiedEvidence.map((p) => p.doi || p.title));

  return (
    <div className="space-y-5">
      {/* Top Scientific Rigor Switch Banner */}
      <div className="border border-[#fca311] bg-[#0a0a0a] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-nerv-display text-2xl sm:text-3xl leading-none tracking-[0.08em]">
            ACADEMIC_GROUNDING // CROSSREF &amp; SEMANTIC SCHOLAR API
          </h2>
          <p className="text-xs text-[#fca311]/75 max-w-3xl">
            When enabled, MAGI automatically extracts scientific concepts before Phase 1, queries
            CrossRef and Semantic Scholar in real time, injects verified DOIs under{' '}
            <span className="text-[#5bf794]">[VERIFIED_EVIDENCE]</span>, and prohibits citing
            unverified external sources.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleAcademicGrounding(!academicGroundingEnabled)}
          className={`flex items-center gap-2.5 px-4 py-2.5 border-2 text-xs font-nerv-mono font-bold tracking-[0.14em] uppercase cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
            academicGroundingEnabled
              ? 'border-[#5bf794] bg-[#5bf794]/15 text-[#5bf794]'
              : 'border-[#fca311]/60 bg-[#060606] text-[#fca311]'
          }`}
        >
          {academicGroundingEnabled ? (
            <CheckSquare className="w-4 h-4" />
          ) : (
            <Square className="w-4 h-4" />
          )}
          [{academicGroundingEnabled ? 'X' : ' '}] ENABLE ACADEMIC GROUNDING
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 6 cols: Live CrossRef / Semantic Scholar Search + Active [VERIFIED_EVIDENCE] Pool */}
        <div className="lg:col-span-6 space-y-4">
          <div className="border border-[#fca311]/70 bg-[#0a0a0a] p-4">
            <div className="text-xs tracking-[0.14em] uppercase font-bold mb-2">
              REAL-TIME LITERATURE LOOKUP (CROSSREF + SEMANTIC SCHOLAR)
            </div>
            <form onSubmit={handleLiveSearch} className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Query peer-reviewed works (e.g., AI governance risk assessment)"
                className="flex-1 bg-[#060606] border border-[#fca311]/60 px-3 py-2 text-xs text-[#ffe3b3] placeholder:text-[#fca311]/40 focus:outline-none focus:border-[#fca311]"
              />
              <button
                type="submit"
                disabled={searching || !searchQuery.trim()}
                className="px-4 py-2 bg-[#fca311] text-[#060606] font-bold text-xs tracking-[0.14em] uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {searching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                QUERY API
              </button>
            </form>

            {searchError && (
              <div className="mt-2.5 border border-[#ff1e38] bg-[#ff1e38]/10 px-3 py-2 text-xs text-[#ff6b7a]">
                {searchError}
              </div>
            )}

            {searchResults.length > 0 && (
              <div className="mt-3 space-y-2 max-h-[260px] overflow-auto pr-1">
                {searchResults.map((paper) => {
                  const key = paper.doi || paper.title;
                  const alreadyPinned = pinnedIds.has(key);
                  return (
                    <div
                      key={paper.id}
                      className="border border-[#fca311]/35 bg-[#060606] p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-[#ffe3b3] leading-snug">{paper.title}</div>
                        <button
                          type="button"
                          disabled={alreadyPinned}
                          onClick={() => onAddVerifiedPapers([paper])}
                          className={`px-2 py-1 text-[10px] tracking-[0.1em] uppercase border shrink-0 cursor-pointer ${
                            alreadyPinned
                              ? 'border-[#5bf794]/40 text-[#5bf794]/60 cursor-default'
                              : 'border-[#5bf794] text-[#5bf794] hover:bg-[#5bf794] hover:text-[#060606]'
                          }`}
                        >
                          {alreadyPinned ? 'PINNED' : '+ PIN EVIDENCE'}
                        </button>
                      </div>
                      <div className="text-[11px] text-[#fca311]/70">
                        {paper.authors.slice(0, 3).join(', ')}
                        {paper.year ? ` (${paper.year})` : ''} · {paper.source}
                        {typeof paper.citationCount === 'number'
                          ? ` · ${paper.citationCount} citations`
                          : ''}
                      </div>
                      {paper.url && paper.url.startsWith('https://') && (
                        <a
                          href={paper.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#5bf794] hover:underline"
                        >
                          {paper.doi ? `https://doi.org/${paper.doi}` : paper.url}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active [VERIFIED_EVIDENCE] Block */}
          <div className="border border-[#5bf794]/60 bg-[#0a0a0a] p-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#5bf794]/30">
              <h3 className="font-nerv-display text-2xl leading-none tracking-[0.08em] text-[#5bf794]">
                [VERIFIED_EVIDENCE] LEDGER ({verifiedEvidence.length})
              </h3>
              <span className="text-[10px] text-[#5bf794]/80 tracking-[0.12em]">
                APA 7 // DOI VERIFIED
              </span>
            </div>

            {verifiedEvidence.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#fca311]/60">
                No verified papers loaded yet. Run a MAGI deliberation with Academic Grounding
                enabled, or query CrossRef / Semantic Scholar above to pin evidence.
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 max-h-[360px] overflow-auto pr-1">
                {verifiedEvidence.map((paper, idx) => (
                  <div
                    key={paper.id}
                    className="border border-[#5bf794]/30 bg-[#060606] p-2.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#5bf794]">
                        [EV-{idx + 1}] · {paper.source.toUpperCase()}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(paper.id, paper.apa7)}
                          className="px-2 py-0.5 border border-[#fca311]/40 text-[10px] text-[#fca311] hover:bg-[#fca311]/15 cursor-pointer flex items-center gap-1"
                        >
                          {copiedId === paper.id ? (
                            <>
                              <Check className="w-3 h-3 text-[#5bf794]" /> COPIED
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> APA 7
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveVerifiedPaper(paper.id)}
                          aria-label="Remove paper from verified evidence"
                          className="p-1 text-[#ff6b7a] hover:bg-[#ff1e38]/15 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-[#ffe3b3]/90 leading-relaxed">{paper.apa7}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 6 cols: Citation & APA 7 Tactical Traffic-Light Auditor */}
        <div className="lg:col-span-6 border border-[#fca311]/70 bg-[#0a0a0a] p-4 flex flex-col">
          <div className="pb-2.5 border-b border-[#fca311]/35">
            <h3 className="font-nerv-display text-2xl leading-none tracking-[0.08em]">
              CITATION &amp; APA 7 TACTICAL AUDITOR
            </h3>
            <p className="text-xs text-[#fca311]/70 mt-1">
              Cross-check references inside any uploaded or generated document against CrossRef and
              Semantic Scholar with tactical traffic-light verification.
            </p>
          </div>

          {/* Quick source loader buttons */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-[#fca311]/65 uppercase tracking-[0.14em] mr-1">
              LOAD SOURCE:
            </span>
            {documents.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => loadFromDoc(doc)}
                className="px-2 py-1 border border-[#fca311]/50 text-[10px] text-[#ffe3b3] hover:bg-[#fca311]/15 cursor-pointer truncate max-w-[180px]"
              >
                <Plus className="w-2.5 h-2.5 inline mr-1" />
                {doc.filename}
              </button>
            ))}
            {latestGeneratedDoc && (
              <button
                type="button"
                onClick={loadFromGenerated}
                className="px-2 py-1 border border-[#5bf794]/60 text-[10px] text-[#5bf794] hover:bg-[#5bf794]/15 cursor-pointer"
              >
                LATEST SYNTHESIS DOC
              </button>
            )}
          </div>

          <textarea
            rows={5}
            value={auditText}
            onChange={(e) => {
              setAuditText(e.target.value);
              setAuditSourceLabel('MANUAL_TEXT');
            }}
            placeholder="Paste a bibliography, APA 7 references section, or academic draft to verify DOIs, detect hallucinated citations, and check APA 7 formatting..."
            className="mt-3 w-full bg-[#060606] border border-[#fca311]/55 p-3 text-xs text-[#ffe3b3] placeholder:text-[#fca311]/40 focus:outline-none focus:border-[#fca311]"
          />

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#fca311]/70 truncate">
              TARGET: <strong className="text-[#fca311]">{auditSourceLabel}</strong>
            </span>
            <button
              type="button"
              onClick={handleRunAudit}
              disabled={auditing || auditText.trim().length < 15}
              className="px-4 py-2 bg-[#fca311] text-[#060606] font-bold text-xs tracking-[0.14em] uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {auditing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              RUN CITATION AUDIT
            </button>
          </div>

          {auditError && (
            <div className="mt-3 border border-[#ff1e38] bg-[#ff1e38]/10 p-2.5 text-xs text-[#ff6b7a]">
              {auditError}
            </div>
          )}

          {/* Traffic Light Audit Report */}
          {auditReport && (
            <div className="mt-4 pt-3 border-t border-[#fca311]/35 space-y-3 flex-1">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="border border-[#5bf794] bg-[#5bf794]/10 py-2">
                  <div className="text-xl font-bold text-[#5bf794]">{auditReport.verifiedCount}</div>
                  <div className="text-[10px] tracking-[0.12em] text-[#5bf794]">VERIFIED</div>
                </div>
                <div className="border border-[#ffb703] bg-[#ffb703]/10 py-2">
                  <div className="text-xl font-bold text-[#ffb703]">{auditReport.partialCount}</div>
                  <div className="text-[10px] tracking-[0.12em] text-[#ffb703]">PARTIAL / APA</div>
                </div>
                <div className="border border-[#ff1e38] bg-[#ff1e38]/12 py-2">
                  <div className="text-xl font-bold text-[#ff6b7a]">
                    {auditReport.unverifiedCount}
                  </div>
                  <div className="text-[10px] tracking-[0.12em] text-[#ff6b7a]">UNVERIFIED</div>
                </div>
              </div>

              <p className="text-xs text-[#ffe3b3]/85 bg-[#060606] border border-[#fca311]/30 p-2.5">
                {auditReport.overallAssessment}
              </p>

              <div className="space-y-2.5 max-h-[340px] overflow-auto pr-1">
                {auditReport.citations.map((cit) => {
                  const style = trafficLightStyles(cit.status);
                  return (
                    <div
                      key={cit.id}
                      className={`border ${style.border} ${style.bg} p-3 text-xs space-y-1.5`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold">
                          {style.icon}
                          <span className={style.text}>{style.label}</span>
                        </div>
                        <span className="text-[10px] text-[#ffe3b3]/80">
                          CONF: {cit.confidence}% · {cit.sourceDatabase}
                        </span>
                      </div>

                      <div className="text-[#ffe3b3]/75 text-[11px]">
                        RAW: <span className="italic">{cit.rawCitation}</span>
                      </div>

                      <div className="text-[#ffe3b3] bg-[#060606]/80 border border-white/10 p-2">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[10px] tracking-[0.12em] text-[#fca311] uppercase">
                            CORRECTED APA 7
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(cit.id, cit.apa7Formatted)}
                            className="text-[10px] text-[#fca311] hover:underline cursor-pointer"
                          >
                            {copiedId === cit.id ? 'COPIED' : 'COPY APA 7'}
                          </button>
                        </div>
                        <div className="leading-relaxed">{cit.apa7Formatted}</div>
                      </div>

                      {cit.apa7Issues.length > 0 && (
                        <div className="text-[11px] text-[#ffb703]">
                          APA 7 NOTES: {cit.apa7Issues.join(' · ')}
                        </div>
                      )}

                      <div className="text-[11px] text-[#ffe3b3]/80 flex flex-wrap items-center justify-between gap-2">
                        <span>{cit.verdictNote}</span>
                        {cit.matchedUrl && cit.matchedUrl.startsWith('https://') && (
                          <a
                            href={cit.matchedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#5bf794] hover:underline"
                          >
                            DOI RECORD <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
