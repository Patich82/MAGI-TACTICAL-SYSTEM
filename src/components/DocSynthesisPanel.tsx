import React, { useState } from 'react';
import {
  FileDown,
  FileText,
  Sparkles,
  Loader2,
  ShieldCheck,
  Download,
} from 'lucide-react';
import type {
  AllowedModel,
  ConsensusStatus,
  DeliberationRecord,
  GeneratedDocument,
  IngestedDocument,
  MagiNodeId,
  NodeVisualState,
  OverrideNodeState,
  SynthesisTemplate,
  VerifiedPaper,
} from '../types/magi';
import {
  exportConsensusReportDocx,
  exportConsensusReportPdf,
  exportSynthesizedDocDocx,
  exportSynthesizedDocMarkdown,
  exportSynthesizedDocPdf,
} from '../utils/nervExport';

interface DocSynthesisPanelProps {
  deliberation: DeliberationRecord | null;
  effectiveStates: Record<MagiNodeId, NodeVisualState>;
  overrides: Record<MagiNodeId, OverrideNodeState>;
  overrideEnabled: boolean;
  effectiveConsensus: ConsensusStatus;
  effectiveConsensusLabel: string;
  dilemmaFallback: string;
  activeDocs: IngestedDocument[];
  verifiedEvidence: VerifiedPaper[];
  model: AllowedModel;
  generatedDoc: GeneratedDocument | null;
  onGeneratedDocChange: (doc: GeneratedDocument) => void;
  onAuditGeneratedDoc: (doc: GeneratedDocument) => void;
}

const TEMPLATES: Array<{ id: SynthesisTemplate; label: string; desc: string }> = [
  {
    id: 'TACTICAL_BRIEFING',
    label: 'NERV TACTICAL BRIEFING',
    desc: 'Classified consensus dossier with tri-node matrix and mitigation protocol.',
  },
  {
    id: 'ACADEMIC_SYNTHESIS_APA7',
    label: 'ACADEMIC SYNTHESIS (APA 7)',
    desc: 'Peer-reviewed style literature synthesis with strict inline APA 7 citations.',
  },
  {
    id: 'EXECUTIVE_MEMORANDUM',
    label: 'EXECUTIVE DECISION MEMO',
    desc: 'Decision briefing with trade-offs, roadmap, and governance safeguards.',
  },
  {
    id: 'RESEARCH_PROPOSAL',
    label: 'RESEARCH PROPOSAL',
    desc: 'Formal problem statement, grounded literature review, and methodology.',
  },
];

export const DocSynthesisPanel: React.FC<DocSynthesisPanelProps> = ({
  deliberation,
  effectiveStates,
  overrides,
  overrideEnabled,
  effectiveConsensus,
  effectiveConsensusLabel,
  dilemmaFallback,
  activeDocs,
  verifiedEvidence,
  model,
  generatedDoc,
  onGeneratedDocChange,
  onAuditGeneratedDoc,
}) => {
  const [template, setTemplate] = useState<SynthesisTemplate>('TACTICAL_BRIEFING');
  const [customInstructions, setCustomInstructions] = useState('');
  const [generating, setGenerating] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const consensusPayload = {
    deliberation,
    effectiveStates,
    overrides,
    overrideEnabled,
    effectiveConsensus,
    effectiveConsensusLabel,
    activeDocNames: activeDocs.map((d) => d.filename),
    verifiedEvidence,
    dilemmaFallback,
  };

  const handleExportConsensusDocx = async () => {
    setExportingDocx(true);
    try {
      await exportConsensusReportDocx(consensusPayload);
    } finally {
      setExportingDocx(false);
    }
  };

  const handleGenerateDocument = async () => {
    setGenerating(true);
    setErrorMsg(null);
    try {
      const nodeSummaries = deliberation
        ? (['BALTHASAR', 'CASPER', 'MELCHIOR'] as MagiNodeId[])
            .map((id) => {
              const n = deliberation.nodes[id];
              const eff = effectiveStates[id];
              return `${n.codeName} (${n.archetype}) — Effective State: ${eff} | Phase 1: ${n.phase1Vote} (${n.phase1Confidence}%) | Summary: ${n.phase1Summary} | Rebuttal: ${n.phase2Rebuttal}`;
            })
            .join('\n')
        : '';

      const res = await fetch('/api/documents/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template,
          customInstructions: customInstructions.trim(),
          dilemma: deliberation?.dilemma || dilemmaFallback,
          consensusLabel: effectiveConsensusLabel,
          nodeSummaries,
          activeDocs: activeDocs.map((d) => ({
            id: d.id,
            filename: d.filename,
            summary: d.summary,
            extractedText: d.extractedText,
          })),
          verifiedEvidence,
          model,
        }),
      });
      const data = (await res.json()) as { document?: GeneratedDocument; error?: string };
      if (!res.ok || !data.document) {
        throw new Error(data.error || 'Document synthesis failed.');
      }
      onGeneratedDocChange(data.document);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Document generation error.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Direct NERV Consensus Report Export Bar */}
      <div className="border-2 border-[#fca311] bg-[#0a0a0a] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] tracking-[0.18em] text-[#fca311]/75 uppercase">
            DIRECT NERV-THEMED TEMPLATE EXPORT // CODE : 127
          </div>
          <h2 className="font-nerv-display text-2xl sm:text-3xl leading-none tracking-[0.08em] mt-0.5">
            FINAL CONSENSUS REPORT &amp; VOTING BREAKDOWN
          </h2>
          <p className="text-xs text-[#fca311]/75 mt-1">
            Formats the active consensus status ({effectiveConsensusLabel}), Phase 1/2 tri-node
            voting matrix{overrideEnabled ? ' (including manual operator overrides)' : ''}, and{' '}
            {verifiedEvidence.length} verified APA 7 citations into a ready-to-distribute NERV
            dossier.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportConsensusReportPdf(consensusPayload)}
            className="px-4 py-2.5 bg-[#fca311] text-[#060606] font-bold text-xs tracking-[0.14em] uppercase flex items-center gap-2 hover:bg-[#ffb703] cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            EXPORT CONSENSUS PDF
          </button>
          <button
            type="button"
            disabled={exportingDocx}
            onClick={() => void handleExportConsensusDocx()}
            className="px-4 py-2.5 border-2 border-[#5bf794] text-[#5bf794] font-bold text-xs tracking-[0.14em] uppercase flex items-center gap-2 hover:bg-[#5bf794] hover:text-[#060606] cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {exportingDocx ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            EXPORT CONSENSUS DOCX
          </button>
        </div>
      </div>

      {/* Custom Grounded Synthesis Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 5 cols: Synthesis Configuration */}
        <div className="lg:col-span-5 border border-[#fca311]/70 bg-[#0a0a0a] p-4 space-y-4">
          <div className="pb-2.5 border-b border-[#fca311]/35">
            <h3 className="font-nerv-display text-2xl leading-none tracking-[0.08em]">
              DOC_SYNTHESIS // GENERATOR
            </h3>
            <p className="text-xs text-[#fca311]/70 mt-1">
              Synthesize a full formal report grounded strictly in active context documents (
              {activeDocs.length}) and verified academic citations ({verifiedEvidence.length}).
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] tracking-[0.14em] uppercase text-[#fca311]/80">
              SELECT DOCUMENT TEMPLATE
            </div>
            <div className="grid grid-cols-1 gap-2">
              {TEMPLATES.map((t) => {
                const selected = template === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTemplate(t.id)}
                    className={`p-3 border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#5bf794] bg-[#5bf794]/10'
                        : 'border-[#fca311]/40 bg-[#060606] hover:border-[#fca311]'
                    }`}
                  >
                    <div
                      className={`text-xs font-bold tracking-[0.12em] ${
                        selected ? 'text-[#5bf794]' : 'text-[#fca311]'
                      }`}
                    >
                      {selected ? '[X] ' : '[ ] '}
                      {t.label}
                    </div>
                    <div className="text-[11px] text-[#ffe3b3]/70 mt-1">{t.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="synthesis-instructions"
              className="block text-[11px] tracking-[0.14em] uppercase text-[#fca311]/80"
            >
              ADDITIONAL DIRECTIVES / FOCUS AREAS
            </label>
            <textarea
              id="synthesis-instructions"
              rows={3}
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="Optional: specify target audience, language (English/Spanish), word depth, or specific tables/sections..."
              className="w-full bg-[#060606] border border-[#fca311]/55 p-2.5 text-xs text-[#ffe3b3] placeholder:text-[#fca311]/40 focus:outline-none focus:border-[#fca311]"
            />
          </div>

          <button
            type="button"
            onClick={handleGenerateDocument}
            disabled={generating}
            className="w-full py-2.5 bg-[#fca311] text-[#060606] font-bold text-xs tracking-[0.16em] uppercase flex items-center justify-center gap-2 hover:bg-[#ffb703] cursor-pointer disabled:opacity-45"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                SYNTHESIZING GROUNDED DOSSIER...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                SYNTHESIZE FULL DOCUMENT
              </>
            )}
          </button>

          {errorMsg && (
            <div className="border border-[#ff1e38] bg-[#ff1e38]/10 p-2.5 text-xs text-[#ff6b7a]">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Right 7 cols: Live Document Preview & Multi-Format Export */}
        <div className="lg:col-span-7 border border-[#fca311]/70 bg-[#0a0a0a] p-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#fca311]/35">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#fca311]" />
              <h3 className="font-nerv-display text-2xl leading-none tracking-[0.08em]">
                SYNTHESIZED DOCUMENT PREVIEW
              </h3>
            </div>

            {generatedDoc && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => exportSynthesizedDocPdf(generatedDoc)}
                  className="px-2.5 py-1 bg-[#fca311] text-[#060606] font-bold text-[11px] tracking-[0.1em] uppercase cursor-pointer hover:bg-[#ffb703]"
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => void exportSynthesizedDocDocx(generatedDoc)}
                  className="px-2.5 py-1 border border-[#5bf794] text-[#5bf794] font-bold text-[11px] tracking-[0.1em] uppercase cursor-pointer hover:bg-[#5bf794] hover:text-[#060606]"
                >
                  DOCX
                </button>
                <button
                  type="button"
                  onClick={() => exportSynthesizedDocMarkdown(generatedDoc)}
                  className="px-2.5 py-1 border border-[#fca311]/60 text-[#fca311] text-[11px] tracking-[0.1em] uppercase cursor-pointer hover:bg-[#fca311]/15"
                >
                  MD
                </button>
                <button
                  type="button"
                  onClick={() => onAuditGeneratedDoc(generatedDoc)}
                  className="px-2.5 py-1 border border-[#5bf794]/60 text-[#5bf794] text-[11px] tracking-[0.1em] uppercase cursor-pointer hover:bg-[#5bf794]/15 flex items-center gap-1"
                >
                  <ShieldCheck className="w-3 h-3" /> AUDIT APA 7
                </button>
              </div>
            )}
          </div>

          {!generatedDoc ? (
            <div className="flex-1 flex flex-col items-center justify-center py-14 text-center text-xs text-[#fca311]/60 space-y-2">
              <p>NO SYNTHESIZED DOCUMENT GENERATED YET.</p>
              <p className="max-w-md text-[#fca311]/50">
                Use the top export bar to immediately download the NERV Consensus Report (PDF/DOCX),
                or select a template on the left to synthesize a full grounded paper or briefing.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4 overflow-auto max-h-[600px] pr-1">
              <div className="border border-[#fca311]/40 bg-[#060606] p-4">
                <div className="text-[10px] tracking-[0.16em] text-[#5bf794] uppercase">
                  {generatedDoc.template} · CONSENSUS: {generatedDoc.consensusTag} · SOURCES:{' '}
                  {generatedDoc.groundedSourceCount}
                </div>
                <input
                  type="text"
                  value={generatedDoc.title}
                  onChange={(e) =>
                    onGeneratedDocChange({ ...generatedDoc, title: e.target.value })
                  }
                  aria-label="Edit document title"
                  className="w-full mt-1 bg-transparent font-nerv-display text-3xl leading-tight tracking-[0.04em] text-[#ffe3b3] focus:outline-none focus:border-b focus:border-[#fca311]"
                />
                <div className="text-xs text-[#fca311]/75 mt-1">{generatedDoc.subtitle}</div>
              </div>

              <div className="border border-[#fca311]/30 bg-[#060606] p-3.5">
                <div className="text-[10px] tracking-[0.16em] text-[#fca311] uppercase mb-1.5">
                  ABSTRACT / EXECUTIVE SUMMARY
                </div>
                <p className="text-xs text-[#ffe3b3]/90 leading-relaxed whitespace-pre-wrap">
                  {generatedDoc.executiveSummary}
                </p>
              </div>

              {generatedDoc.sections.map((section, idx) => (
                <div key={idx} className="border border-[#fca311]/25 bg-[#060606] p-3.5 space-y-1.5">
                  <h4 className="font-nerv-display text-xl tracking-[0.06em] text-[#fca311]">
                    {section.heading}
                  </h4>
                  <p className="text-xs text-[#ffe3b3]/90 leading-relaxed whitespace-pre-wrap">
                    {section.body}
                  </p>
                </div>
              ))}

              {generatedDoc.referencesApa7.length > 0 && (
                <div className="border border-[#5bf794]/40 bg-[#060606] p-3.5 space-y-2">
                  <div className="text-[11px] font-bold tracking-[0.14em] text-[#5bf794] uppercase">
                    REFERENCES (APA 7 // VERIFIED GROUNDING)
                  </div>
                  <ul className="space-y-2 text-xs text-[#ffe3b3]/85">
                    {generatedDoc.referencesApa7.map((ref, idx) => (
                      <li key={idx} className="pl-5 -indent-5 leading-relaxed">
                        {ref}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
