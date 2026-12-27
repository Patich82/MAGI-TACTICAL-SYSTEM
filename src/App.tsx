import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  CheckSquare,
  FileDown,
  Download,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { MagiCoreHub } from './components/MagiCoreHub';
import { OperatorOverridePanel } from './components/OperatorOverridePanel';
import { NodeVerdictDrawer } from './components/NodeVerdictDrawer';
import { DataIngestPanel } from './components/DataIngestPanel';
import { AcademicGroundingPanel } from './components/AcademicGroundingPanel';
import { DocSynthesisPanel } from './components/DocSynthesisPanel';
import { exportConsensusReportDocx, exportConsensusReportPdf } from './utils/nervExport';
import type {
  ActiveTab,
  AllowedModel,
  ConsensusStatus,
  DeliberationRecord,
  GeneratedDocument,
  IngestedDocument,
  MagiNodeId,
  NodeDeliberationResult,
  NodeVisualState,
  OverrideNodeState,
  VerifiedPaper,
} from './types/magi';

const STORAGE_KEYS = {
  DOCS: 'magi_tactical_docs_v1',
  EVIDENCE: 'magi_tactical_evidence_v1',
  HISTORY: 'magi_tactical_history_v1',
};

const QUICK_SCENARIOS = [
  'Should our hospital network deploy an autonomous clinical triage LLM across emergency departments prior to multi-center randomized controlled validation?',
  'Evaluate whether municipal transit authorities should mandate real-time biometric fare verification versus privacy-preserving smart cards.',
  'Assess deploying stratospheric aerosol injection field trials to mitigate extreme regional heatwaves despite cross-border governance uncertainty.',
];

function computeEffectiveConsensus(
  states: Record<MagiNodeId, NodeVisualState>,
  isDeliberating: boolean
): { status: ConsensusStatus; label: string } {
  if (isDeliberating) {
    return { status: 'DELIBERATING', label: 'DELIBERATING // PHASE ACTIVE' };
  }
  const vals = [states.BALTHASAR, states.CASPER, states.MELCHIOR];
  if (vals.every((v) => v === 'STANDBY')) {
    return { status: 'STANDBY', label: 'STANDBY // AWAITING DIRECTIVE' };
  }
  const aff = vals.filter((v) => v === 'AFFIRMATIVE').length;
  const neg = vals.filter((v) => v === 'NEGATIVE' || v === 'LOCKOUT').length;
  const hold = vals.filter((v) => v === 'HOLD').length;

  if (aff === 3) {
    return { status: 'ALL_GREEN', label: 'ALL GREEN / COMPLETE' };
  }
  if (hold === 3) {
    return { status: 'HOLD', label: 'HOLD / TACTICAL SUSPENSION' };
  }
  if (aff === 2 && (neg === 1 || hold === 1)) {
    return { status: 'RESTRICTED_PASS', label: 'RESTRICTED PASS / SPLIT DECISION' };
  }
  if (neg >= 2) {
    return { status: 'LOCKOUT', label: 'TACTICAL ALERT / LOCKOUT' };
  }
  if (hold >= 1 && neg >= 1) {
    return { status: 'LOCKOUT', label: 'TACTICAL ALERT / LOCKOUT' };
  }
  return { status: 'HOLD', label: 'HOLD / PARTIAL SUSPENSION' };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('MAGI_CORE');
  const [model, setModel] = useState<AllowedModel>('gemini-3.1-flash-lite');
  const [academicGroundingEnabled, setAcademicGroundingEnabled] = useState<boolean>(true);
  const [dilemma, setDilemma] = useState<string>(QUICK_SCENARIOS[0]);

  // Persistent Document Context & Verified Evidence
  const [documents, setDocuments] = useState<IngestedDocument[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.DOCS);
      return saved ? (JSON.parse(saved) as IngestedDocument[]) : [];
    } catch {
      return [];
    }
  });

  const [verifiedEvidence, setVerifiedEvidence] = useState<VerifiedPaper[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EVIDENCE);
      return saved ? (JSON.parse(saved) as VerifiedPaper[]) : [];
    } catch {
      return [];
    }
  });

  const [history, setHistory] = useState<DeliberationRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HISTORY);
      return saved ? (JSON.parse(saved) as DeliberationRecord[]) : [];
    } catch {
      return [];
    }
  });

  // Live MAGI deliberation state
  const [isDeliberating, setIsDeliberating] = useState(false);
  const [phaseStatusLabel, setPhaseStatusLabel] = useState('STANDBY // MAGI TRI-NODE READY');
  const [deliberationError, setDeliberationError] = useState<string | null>(null);
  const [baseNodeStates, setBaseNodeStates] = useState<Record<MagiNodeId, NodeVisualState>>({
    BALTHASAR: 'STANDBY',
    CASPER: 'STANDBY',
    MELCHIOR: 'STANDBY',
  });
  const [nodeResults, setNodeResults] = useState<Partial<Record<MagiNodeId, NodeDeliberationResult>>>({});
  const [latestDeliberation, setLatestDeliberation] = useState<DeliberationRecord | null>(null);
  const [selectedNode, setSelectedNode] = useState<MagiNodeId>('BALTHASAR');

  // Operator Override Panel state
  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [overrides, setOverrides] = useState<Record<MagiNodeId, OverrideNodeState>>({
    BALTHASAR: 'AUTO',
    CASPER: 'AUTO',
    MELCHIOR: 'AUTO',
  });

  // Module B Auditor prefill & Module C synthesized document
  const [auditPrefillText, setAuditPrefillText] = useState('');
  const [auditPrefillLabel, setAuditPrefillLabel] = useState('');
  const [generatedDoc, setGeneratedDoc] = useState<GeneratedDocument | null>(null);
  const [exportingDocx, setExportingDocx] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.DOCS, JSON.stringify(documents.slice(0, 12)));
    } catch {
      // ignore storage quota overflow for very large extracted docs
    }
  }, [documents]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.EVIDENCE, JSON.stringify(verifiedEvidence.slice(0, 24)));
    } catch {
      // ignore
    }
  }, [verifiedEvidence]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history.slice(0, 8)));
    } catch {
      // ignore
    }
  }, [history]);

  const activeDocs = useMemo(() => documents.filter((d) => d.active), [documents]);

  // Compute effective node visual states combining live AI state + Operator Override + Lockout strobe
  const effectiveNodeStates = useMemo<Record<MagiNodeId, NodeVisualState>>(() => {
    const raw: Record<MagiNodeId, NodeVisualState> = {
      BALTHASAR:
        overrideEnabled && overrides.BALTHASAR !== 'AUTO'
          ? overrides.BALTHASAR
          : baseNodeStates.BALTHASAR,
      CASPER:
        overrideEnabled && overrides.CASPER !== 'AUTO' ? overrides.CASPER : baseNodeStates.CASPER,
      MELCHIOR:
        overrideEnabled && overrides.MELCHIOR !== 'AUTO'
          ? overrides.MELCHIOR
          : baseNodeStates.MELCHIOR,
    };

    if (isDeliberating) return raw;

    const negCount = Object.values(raw).filter((s) => s === 'NEGATIVE').length;
    const affCount = Object.values(raw).filter((s) => s === 'AFFIRMATIVE').length;

    // Trigger rapid red/black LOCKOUT strobe on negative nodes when a tactical lockout discord occurs (e.g., 2 negative + 1 affirmative or 3 negative)
    if (negCount >= 2 && (affCount >= 1 || negCount === 3)) {
      return {
        BALTHASAR: raw.BALTHASAR === 'NEGATIVE' ? 'LOCKOUT' : raw.BALTHASAR,
        CASPER: raw.CASPER === 'NEGATIVE' ? 'LOCKOUT' : raw.CASPER,
        MELCHIOR: raw.MELCHIOR === 'NEGATIVE' ? 'LOCKOUT' : raw.MELCHIOR,
      };
    }
    return raw;
  }, [baseNodeStates, overrides, overrideEnabled, isDeliberating]);

  const effectiveConsensus = useMemo(
    () => computeEffectiveConsensus(effectiveNodeStates, isDeliberating),
    [effectiveNodeStates, isDeliberating]
  );

  const mergeVerifiedPapers = (incoming: VerifiedPaper[]) => {
    if (incoming.length === 0) return;
    setVerifiedEvidence((prev) => {
      const seen = new Set(prev.map((p) => p.doi?.toLowerCase() || p.title.toLowerCase()));
      const additions = incoming.filter((p) => {
        const key = p.doi?.toLowerCase() || p.title.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return [...additions, ...prev].slice(0, 24);
    });
  };

  const handleRunDeliberation = async () => {
    if (isDeliberating) {
      abortRef.current?.abort();
      setIsDeliberating(false);
      setPhaseStatusLabel('ABORTED BY OPERATOR // STANDBY');
      setBaseNodeStates({ BALTHASAR: 'STANDBY', CASPER: 'STANDBY', MELCHIOR: 'STANDBY' });
      return;
    }

    if (dilemma.trim().length < 5) {
      setDeliberationError('Enter a tactical directive (at least 5 characters) before executing.');
      return;
    }

    setDeliberationError(null);
    setIsDeliberating(true);
    setNodeResults({});
    setBaseNodeStates({
      BALTHASAR: 'DELIBERATING',
      CASPER: 'DELIBERATING',
      MELCHIOR: 'DELIBERATING',
    });
    setPhaseStatusLabel(
      academicGroundingEnabled
        ? 'PHASE 0 // QUERYING CROSSREF & SEMANTIC SCHOLAR...'
        : 'PHASE 1 // DISPATCHING TRI-NODE DELIBERATION...'
    );

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/magi/deliberate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          dilemma: dilemma.trim(),
          model,
          academicGroundingEnabled,
          activeDocs: activeDocs.map((d) => ({
            id: d.id,
            filename: d.filename,
            summary: d.summary,
            extractedText: d.extractedText,
          })),
        }),
      });

      if (!response.ok) {
        const errJson = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Deliberation request failed (${response.status})`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('Unable to open MAGI telemetry stream.');

      const decoder = new TextDecoder();
      let buffer = '';
      let receivedComplete = false;

      const processChunk = (chunk: string) => {
        const lines = chunk
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.startsWith('data:'));
        if (lines.length === 0) return;

        const jsonStr = lines.map((l) => l.replace(/^data:\s*/, '')).join('\n');
        let evt: { type: string; payload: Record<string, unknown> };
        try {
          evt = JSON.parse(jsonStr) as { type: string; payload: Record<string, unknown> };
        } catch {
          return;
        }

        if (evt.type === 'PHASE_0_START') {
          setPhaseStatusLabel(String(evt.payload.message || 'PHASE 0 // ACADEMIC GROUNDING...'));
        } else if (evt.type === 'PHASE_0_COMPLETE') {
          const papers = (evt.payload.verifiedEvidence as VerifiedPaper[]) ?? [];
          if (papers.length > 0) {
            setVerifiedEvidence(papers);
          }
          setPhaseStatusLabel(
            `PHASE 0 COMPLETE // ${papers.length} VERIFIED PAPERS INJECTED INTO [VERIFIED_EVIDENCE]`
          );
        } else if (evt.type === 'PHASE_1_START') {
          setPhaseStatusLabel('PHASE 1 // INDEPENDENT TRI-NODE EVALUATION IN PROGRESS...');
        } else if (evt.type === 'PHASE_1_NODE_DONE') {
          const nodeId = evt.payload.nodeId as MagiNodeId;
          const vote = evt.payload.vote as NodeVisualState;
          setBaseNodeStates((prev) => ({ ...prev, [nodeId]: vote }));
          setPhaseStatusLabel(`PHASE 1 // ${nodeId} REGISTERED ${vote}`);
        } else if (evt.type === 'PHASE_2_START') {
          setBaseNodeStates({
            BALTHASAR: 'DELIBERATING',
            CASPER: 'DELIBERATING',
            MELCHIOR: 'DELIBERATING',
          });
          setPhaseStatusLabel('PHASE 2 // CROSS-NODE REBUTTAL & FINAL BINDING VOTE...');
        } else if (evt.type === 'PHASE_2_NODE_DONE') {
          const nodeId = evt.payload.nodeId as MagiNodeId;
          const result = evt.payload.result as NodeDeliberationResult;
          setNodeResults((prev) => ({ ...prev, [nodeId]: result }));
          setBaseNodeStates((prev) => ({ ...prev, [nodeId]: result.finalVote }));
        } else if (evt.type === 'COMPLETE') {
          receivedComplete = true;
          const record = evt.payload as unknown as DeliberationRecord;
          setLatestDeliberation(record);
          setNodeResults(record.nodes);
          setBaseNodeStates({
            BALTHASAR: record.nodes.BALTHASAR.finalVote,
            CASPER: record.nodes.CASPER.finalVote,
            MELCHIOR: record.nodes.MELCHIOR.finalVote,
          });
          setHistory((prev) => [record, ...prev].slice(0, 8));
          setPhaseStatusLabel(`DELIBERATION COMPLETE // ${record.consensusLabel}`);
        } else if (evt.type === 'ERROR') {
          throw new Error(String(evt.payload.message || 'MAGI core encountered an error.'));
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          if (buffer.trim()) {
            for (const chunk of buffer.split(/\r?\n\r?\n/)) {
              processChunk(chunk);
            }
          }
          break;
        }
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() || '';
        for (const chunk of parts) {
          processChunk(chunk);
        }
      }

      if (!receivedComplete) {
        throw new Error('MAGI telemetry stream closed before completing final consensus. Retry the evaluation.');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'Deliberation stream failed.';
        setDeliberationError(msg);
        setPhaseStatusLabel('TACTICAL ERROR // DELIBERATION INTERRUPTED');
        setBaseNodeStates({ BALTHASAR: 'STANDBY', CASPER: 'STANDBY', MELCHIOR: 'STANDBY' });
      }
    } finally {
      setIsDeliberating(false);
    }
  };

  const handleResetConsole = () => {
    setBaseNodeStates({ BALTHASAR: 'STANDBY', CASPER: 'STANDBY', MELCHIOR: 'STANDBY' });
    setNodeResults({});
    setLatestDeliberation(null);
    setDeliberationError(null);
    setOverrides({ BALTHASAR: 'AUTO', CASPER: 'AUTO', MELCHIOR: 'AUTO' });
    setOverrideEnabled(false);
    setPhaseStatusLabel('STANDBY // MAGI TRI-NODE READY');
  };

  const handleLoadHistoryRecord = (record: DeliberationRecord) => {
    setDilemma(record.dilemma);
    setLatestDeliberation(record);
    setNodeResults(record.nodes);
    setBaseNodeStates({
      BALTHASAR: record.nodes.BALTHASAR.finalVote,
      CASPER: record.nodes.CASPER.finalVote,
      MELCHIOR: record.nodes.MELCHIOR.finalVote,
    });
    if (record.verifiedEvidence.length > 0) {
      setVerifiedEvidence(record.verifiedEvidence);
    }
    setPhaseStatusLabel(`ARCHIVE LOADED // ${record.consensusLabel}`);
  };

  const consensusBoxClass = useMemo(() => {
    switch (effectiveConsensus.status) {
      case 'ALL_GREEN':
        return 'nerv-double-green bg-[#5bf794]/10 text-[#5bf794]';
      case 'RESTRICTED_PASS':
      case 'HOLD':
        return 'nerv-double-yellow bg-[#ffb703]/10 text-[#ffb703]';
      case 'LOCKOUT':
        return 'nerv-double-red bg-[#ff1e38]/15 text-[#ff1e38]';
      case 'DELIBERATING':
        return 'nerv-double-yellow bg-[#ffb703]/15 text-[#ffb703] animate-magi-deliberating';
      default:
        return 'nerv-double-amber bg-[#0a0a0a] text-[#fca311]';
    }
  }, [effectiveConsensus.status]);

  const consensusExportPayload = {
    deliberation: latestDeliberation,
    effectiveStates: effectiveNodeStates,
    overrides,
    overrideEnabled,
    effectiveConsensus: effectiveConsensus.status,
    effectiveConsensusLabel: effectiveConsensus.label,
    activeDocNames: activeDocs.map((d) => d.filename),
    verifiedEvidence,
    dilemmaFallback: dilemma,
  };

  const handleDirectExportDocx = async () => {
    setExportingDocx(true);
    try {
      await exportConsensusReportDocx(consensusExportPayload);
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060606] text-[#fca311] relative font-nerv-mono">
      {/* Subtle CRT scanline overlay */}
      <div className="fixed inset-0 pointer-events-none nerv-scanlines z-50" aria-hidden="true" />

      {/* Top Tactical Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[#060606]/95 border-b-2 border-[#fca311] px-4 sm:px-6 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveTab('MAGI_CORE')}
            className="font-nerv-display text-3xl font-bold leading-none tracking-[0.12em] text-[#fca311] whitespace-nowrap shrink-0 cursor-pointer"
          >
            NERV // MAGI
          </button>

          {/* Tactical Tabs */}
          <nav
            aria-label="MAGI Modules"
            className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto"
          >
            {(
              [
                { id: 'MAGI_CORE', label: 'MAGI_CORE' },
                { id: 'DATA_INGEST', label: `[ DATA_INGEST // CONTEXT (${activeDocs.length}) ]` },
                {
                  id: 'ACADEMIC_GROUNDING',
                  label: `[ ACADEMIC_GROUNDING // API (${verifiedEvidence.length}) ]`,
                },
                { id: 'DOC_SYNTHESIS', label: '[ DOC_SYNTHESIS // EXPORT ]' },
              ] as Array<{ id: ActiveTab; label: string }>
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-[11px] sm:text-xs font-nerv-mono tracking-[0.1em] uppercase border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#fca311] text-[#060606] border-[#fca311] font-bold'
                      : 'bg-[#0a0a0a] text-[#fca311] border-[#fca311]/45 hover:border-[#fca311] hover:bg-[#fca311]/10'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Gemini Core Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="model-select" className="text-[10px] tracking-[0.14em] text-[#fca311]/70 hidden xl:inline">
              CORE_ENGINE:
            </label>
            <select
              id="model-select"
              value={model}
              onChange={(e) => setModel(e.target.value as AllowedModel)}
              className="bg-[#0a0a0a] border border-[#fca311] px-2.5 py-1.5 text-[11px] font-nerv-mono text-[#fca311] tracking-[0.08em] uppercase focus:outline-none cursor-pointer"
            >
              <option value="gemini-3.1-flash-lite">GEMINI-3.1-FLASH-LITE (FAST)</option>
              <option value="gemini-4-hydrogen">GEMINI-4-HYDROGEN (DEEP)</option>
            </select>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-4 relative z-10">
        {/* Authentic Evangelion NERV Top Double-Bordered Framing Strip */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
          <div className="md:col-span-3 nerv-double-amber bg-[#0a0a0a] px-3 py-2 flex items-center justify-center">
            <span className="font-nerv-display text-2xl sm:text-3xl font-bold leading-none tracking-[0.14em] text-[#fca311] whitespace-nowrap">
              PERIODIC CHECK
            </span>
          </div>

          <div className="md:col-span-6 border border-[#fca311]/60 bg-[#0a0a0a] px-3 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] tracking-[0.1em] text-[#fca311]">
            <span>CODE : 127</span>
            <span aria-hidden="true">|</span>
            <span>FILE : TACTICAL_EVAL</span>
            <span aria-hidden="true">|</span>
            <span>EXTENSION : 0256</span>
            <span aria-hidden="true">|</span>
            <span>EXEC_MODE : ARMED / ON</span>
            <span aria-hidden="true">|</span>
            <span className="text-[#5bf794] font-bold">PRIORITY : ALPHA-1</span>
          </div>

          <div className="md:col-span-3 nerv-double-amber bg-[#0a0a0a] px-3 py-2 flex items-center justify-center">
            <span className="font-nerv-display text-2xl sm:text-3xl font-bold leading-none tracking-[0.14em] text-[#fca311] whitespace-nowrap">
              PERIODIC CHECK
            </span>
          </div>
        </div>

        {/* MAIN VIEW: UNALTERED MAGI NERV HUD CORE */}
        {activeTab === 'MAGI_CORE' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT 3 COLS: Military Telemetry + Operator Override Panel */}
            <aside className="lg:col-span-3 space-y-4">
              <div className="border border-[#fca311]/70 bg-[#0a0a0a] p-3 text-xs space-y-1.5">
                <div className="font-nerv-display text-xl leading-none tracking-[0.12em] border-b border-[#fca311]/35 pb-1.5 mb-2">
                  SYSTEM TELEMETRY
                </div>
                <div className="flex justify-between">
                  <span className="text-[#fca311]/70">CODE :</span>
                  <span className="font-bold">127</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#fca311]/70">FILE :</span>
                  <span className="font-bold">TACTICAL_EVAL</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#fca311]/70">EXTENSION :</span>
                  <span className="font-bold">0256</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#fca311]/70">EXEC_MODE :</span>
                  <span className="font-bold text-[#5bf794]">ARMED / ON</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#fca311]/70">PRIORITY :</span>
                  <span className="font-bold text-[#ffb703]">ALPHA-1</span>
                </div>
                <div className="pt-2 mt-2 border-t border-[#fca311]/25 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#fca311]/70">ACTIVE DOCS :</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('DATA_INGEST')}
                      className="text-[#5bf794] underline cursor-pointer"
                    >
                      {activeDocs.length} LOADED
                    </button>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#fca311]/70">GROUNDING :</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('ACADEMIC_GROUNDING')}
                      className={`underline cursor-pointer ${
                        academicGroundingEnabled ? 'text-[#5bf794]' : 'text-[#fca311]/60'
                      }`}
                    >
                      {academicGroundingEnabled ? 'API ON' : 'OFF'} ({verifiedEvidence.length})
                    </button>
                  </div>
                </div>
              </div>

              {/* Authorized Operator Override Panel */}
              <OperatorOverridePanel
                overrideEnabled={overrideEnabled}
                onToggleOverrideEnabled={setOverrideEnabled}
                overrides={overrides}
                onChangeNodeOverride={(nodeId, state) =>
                  setOverrides((prev) => ({ ...prev, [nodeId]: state }))
                }
                onResetAll={() => {
                  setOverrides({ BALTHASAR: 'AUTO', CASPER: 'AUTO', MELCHIOR: 'AUTO' });
                  setOverrideEnabled(false);
                }}
              />

              {/* Compact Deliberation Archive */}
              {history.length > 0 && (
                <div className="border border-[#fca311]/50 bg-[#0a0a0a] p-3">
                  <div className="text-[10px] tracking-[0.16em] text-[#fca311]/75 uppercase mb-2">
                    RECENT MAGI LOGS ({history.length})
                  </div>
                  <div className="space-y-1.5 max-h-[160px] overflow-auto">
                    {history.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleLoadHistoryRecord(item)}
                        className="w-full text-left p-2 border border-[#fca311]/25 hover:border-[#fca311] bg-[#060606] text-[11px] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span
                            className={
                              item.consensus === 'ALL_GREEN'
                                ? 'text-[#5bf794]'
                                : item.consensus === 'RESTRICTED_PASS'
                                  ? 'text-[#ffb703]'
                                  : 'text-[#ff6b7a]'
                            }
                          >
                            {item.consensusLabel}
                          </span>
                          <span className="text-[#fca311]/55">
                            {item.affirmativeCount}-{item.negativeCount}
                          </span>
                        </div>
                        <div className="text-[#ffe3b3]/85 truncate mt-0.5">{item.dilemma}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </aside>

            {/* CENTER 6 COLS: Iconic Polygonal MAGI Core + Directive Execution Console */}
            <section className="lg:col-span-6 space-y-4">
              <div className="border border-[#fca311]/70 bg-[#080808] p-4 sm:p-5">
                <MagiCoreHub
                  nodeStates={effectiveNodeStates}
                  nodeResults={nodeResults}
                  overrides={overrides}
                  overrideEnabled={overrideEnabled}
                  selectedNode={selectedNode}
                  onSelectNode={setSelectedNode}
                  phaseStatusLabel={phaseStatusLabel}
                />
              </div>

              {/* Deliberation Directive Terminal */}
              <div className="border border-[#fca311] bg-[#0a0a0a] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="magi-dilemma-input"
                    className="font-nerv-display text-2xl leading-none tracking-[0.08em]"
                  >
                    TACTICAL DIRECTIVE INPUT
                  </label>
                  <button
                    type="button"
                    onClick={() => setAcademicGroundingEnabled((v) => !v)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 border text-[11px] tracking-[0.1em] uppercase cursor-pointer transition-colors ${
                      academicGroundingEnabled
                        ? 'border-[#5bf794] text-[#5bf794] bg-[#5bf794]/10'
                        : 'border-[#fca311]/50 text-[#fca311]/75'
                    }`}
                  >
                    {academicGroundingEnabled ? (
                      <CheckSquare className="w-3.5 h-3.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5" />
                    )}
                    [{academicGroundingEnabled ? 'X' : ' '}] ACADEMIC GROUNDING
                  </button>
                </div>

                <textarea
                  id="magi-dilemma-input"
                  rows={3}
                  value={dilemma}
                  onChange={(e) => setDilemma(e.target.value)}
                  placeholder="Enter a scientific, policy, operational, or strategic dilemma for BALTHASAR-2, CASPER-3, and MELCHIOR-1 to deliberate..."
                  className="w-full bg-[#060606] border border-[#fca311]/60 p-3 text-xs sm:text-sm text-[#ffe3b3] placeholder:text-[#fca311]/40 focus:outline-none focus:border-[#fca311]"
                />

                {/* Quick tactical presets */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="text-[#fca311]/60 uppercase tracking-[0.12em]">SCENARIOS:</span>
                  {QUICK_SCENARIOS.map((sc, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setDilemma(sc)}
                      className="px-2 py-0.5 border border-[#fca311]/35 text-[#fca311]/85 hover:border-[#fca311] hover:bg-[#fca311]/10 cursor-pointer"
                    >
                      CASE 0{idx + 1}
                    </button>
                  ))}
                </div>

                {deliberationError && (
                  <div className="border border-[#ff1e38] bg-[#ff1e38]/12 p-2.5 text-xs text-[#ff6b7a]">
                    {deliberationError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="text-[11px] text-[#fca311]/70">
                    CONTEXT: <strong>{activeDocs.length}</strong> DOCS ·{' '}
                    <strong>{academicGroundingEnabled ? 'CROSSREF+S2 LIVE' : 'LOCAL ONLY'}</strong>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetConsole}
                      className="px-3 py-2 border border-[#fca311]/60 text-xs tracking-[0.12em] uppercase hover:bg-[#fca311]/15 cursor-pointer flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      RESET
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRunDeliberation()}
                      className={`px-5 py-2 font-bold text-xs tracking-[0.16em] uppercase flex items-center gap-2 cursor-pointer transition-colors ${
                        isDeliberating
                          ? 'bg-[#ff1e38] text-white hover:bg-[#e11d34]'
                          : 'bg-[#fca311] text-[#060606] hover:bg-[#ffb703]'
                      }`}
                    >
                      {isDeliberating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          ABORT DELIBERATION
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" />
                          EXECUTE MAGI VOTE
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* RIGHT 3 COLS: Consensus Readout Box + Direct NERV PDF/DOCX Export + Node Verdict Inspector */}
            <aside className="lg:col-span-3 space-y-4">
              {/* Side Consensus Indicator Box */}
              <div className={`${consensusBoxClass} p-3.5 text-center transition-colors`}>
                <div className="text-[10px] tracking-[0.2em] uppercase opacity-80">
                  CONSENSUS STATUS
                </div>
                <div className="font-nerv-display text-3xl font-bold leading-tight tracking-[0.06em] mt-1">
                  {effectiveConsensus.label}
                </div>
                {overrideEnabled && (
                  <div className="mt-1.5 text-[10px] tracking-[0.16em] font-bold uppercase text-[#ff8a96]">
                    [ MANUAL OVERRIDE ACTIVE ]
                  </div>
                )}

                {/* Direct NERV Template Export Actions */}
                <div className="mt-3 pt-2.5 border-t border-current/25 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => exportConsensusReportPdf(consensusExportPayload)}
                    className="py-1.5 px-2 bg-[#060606] border border-[#fca311] text-[#fca311] hover:bg-[#fca311] hover:text-[#060606] text-[10px] font-bold tracking-[0.12em] uppercase flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    NERV PDF
                  </button>
                  <button
                    type="button"
                    disabled={exportingDocx}
                    onClick={() => void handleDirectExportDocx()}
                    className="py-1.5 px-2 bg-[#060606] border border-[#5bf794] text-[#5bf794] hover:bg-[#5bf794] hover:text-[#060606] text-[10px] font-bold tracking-[0.12em] uppercase flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {exportingDocx ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    NERV DOCX
                  </button>
                </div>
              </div>

              {/* Selected Node Detailed Verdict Inspector */}
              <NodeVerdictDrawer
                selectedNode={selectedNode}
                onSelectNode={setSelectedNode}
                nodeResults={nodeResults}
                effectiveStates={effectiveNodeStates}
                overrides={overrides}
                overrideEnabled={overrideEnabled}
              />
            </aside>
          </div>
        )}

        {/* MODULE A: DOCUMENT INGESTION */}
        {activeTab === 'DATA_INGEST' && (
          <DataIngestPanel
            documents={documents}
            model={model}
            onAddDocument={(doc) => setDocuments((prev) => [doc, ...prev])}
            onToggleDocument={(id) =>
              setDocuments((prev) =>
                prev.map((d) => (d.id === id ? { ...d, active: !d.active } : d))
              )
            }
            onRemoveDocument={(id) =>
              setDocuments((prev) => prev.filter((d) => d.id !== id))
            }
            onToggleAll={(active) =>
              setDocuments((prev) => prev.map((d) => ({ ...d, active })))
            }
            onSendToAuditor={(doc) => {
              setAuditPrefillText(doc.extractedText);
              setAuditPrefillLabel(doc.filename);
              setActiveTab('ACADEMIC_GROUNDING');
            }}
          />
        )}

        {/* MODULE B: ACADEMIC GROUNDING & APA 7 AUDITOR */}
        {activeTab === 'ACADEMIC_GROUNDING' && (
          <AcademicGroundingPanel
            academicGroundingEnabled={academicGroundingEnabled}
            onToggleAcademicGrounding={setAcademicGroundingEnabled}
            verifiedEvidence={verifiedEvidence}
            onAddVerifiedPapers={mergeVerifiedPapers}
            onRemoveVerifiedPaper={(id) =>
              setVerifiedEvidence((prev) => prev.filter((p) => p.id !== id))
            }
            documents={documents}
            latestGeneratedDoc={generatedDoc}
            model={model}
            auditPrefillText={auditPrefillText}
            auditPrefillLabel={auditPrefillLabel}
            onConsumePrefill={() => {
              setAuditPrefillText('');
              setAuditPrefillLabel('');
            }}
          />
        )}

        {/* MODULE C: DOCUMENT SYNTHESIS & NERV EXPORT */}
        {activeTab === 'DOC_SYNTHESIS' && (
          <DocSynthesisPanel
            deliberation={latestDeliberation}
            effectiveStates={effectiveNodeStates}
            overrides={overrides}
            overrideEnabled={overrideEnabled}
            effectiveConsensus={effectiveConsensus.status}
            effectiveConsensusLabel={effectiveConsensus.label}
            dilemmaFallback={dilemma}
            activeDocs={activeDocs}
            verifiedEvidence={verifiedEvidence}
            model={model}
            generatedDoc={generatedDoc}
            onGeneratedDocChange={setGeneratedDoc}
            onAuditGeneratedDoc={(doc) => {
              const combined = [
                doc.title,
                doc.executiveSummary,
                ...doc.sections.map((s) => `${s.heading}\n${s.body}`),
                'References:',
                ...doc.referencesApa7,
              ].join('\n\n');
              setAuditPrefillText(combined);
              setAuditPrefillLabel(doc.title);
              setActiveTab('ACADEMIC_GROUNDING');
            }}
          />
        )}
      </main>
    </div>
  );
}
