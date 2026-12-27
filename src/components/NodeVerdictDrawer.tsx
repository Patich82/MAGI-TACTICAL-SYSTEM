import React from 'react';
import type {
  MagiNodeId,
  NodeDeliberationResult,
  NodeVisualState,
  OverrideNodeState,
} from '../types/magi';

interface NodeVerdictDrawerProps {
  selectedNode: MagiNodeId;
  onSelectNode: (id: MagiNodeId) => void;
  nodeResults: Partial<Record<MagiNodeId, NodeDeliberationResult>>;
  effectiveStates: Record<MagiNodeId, NodeVisualState>;
  overrides: Record<MagiNodeId, OverrideNodeState>;
  overrideEnabled: boolean;
}

const NODE_TABS: Array<{ id: MagiNodeId; short: string; role: string }> = [
  { id: 'BALTHASAR', short: 'BALTHASAR・2', role: 'MOTHER' },
  { id: 'CASPER', short: 'CASPER・3', role: 'WOMAN' },
  { id: 'MELCHIOR', short: 'MELCHIOR・1', role: 'SCIENTIST' },
];

export const NodeVerdictDrawer: React.FC<NodeVerdictDrawerProps> = ({
  selectedNode,
  onSelectNode,
  nodeResults,
  effectiveStates,
  overrides,
  overrideEnabled,
}) => {
  const result = nodeResults[selectedNode];
  const state = effectiveStates[selectedNode];
  const isManual = overrideEnabled && overrides[selectedNode] !== 'AUTO';

  return (
    <section
      aria-label="Selected MAGI Node Verdict Inspector"
      className="border border-[#fca311]/70 bg-[#0a0a0a] p-3 flex flex-col"
    >
      <div className="text-[10px] tracking-[0.16em] text-[#fca311]/70 uppercase mb-2">
        NODE VERDICT TELEMETRY
      </div>

      {/* Node switcher tabs */}
      <div className="grid grid-cols-3 gap-1 mb-3">
        {NODE_TABS.map((tab) => {
          const active = selectedNode === tab.id;
          const st = effectiveStates[tab.id];
          const dotColor =
            st === 'AFFIRMATIVE'
              ? 'text-[#5bf794]'
              : st === 'NEGATIVE' || st === 'LOCKOUT'
                ? 'text-[#ff1e38]'
                : 'text-[#ffb703]';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectNode(tab.id)}
              className={`py-1.5 px-1 border text-[10px] font-nerv-mono tracking-[0.06em] uppercase cursor-pointer transition-colors truncate ${
                active
                  ? 'border-[#fca311] bg-[#fca311] text-[#060606] font-bold'
                  : 'border-[#fca311]/35 bg-[#060606] text-[#fca311]/80 hover:border-[#fca311]'
              }`}
            >
              <span className={active ? 'text-[#060606]' : dotColor}>■ </span>
              {tab.id.slice(0, 4)}
            </button>
          );
        })}
      </div>

      {isManual && (
        <div className="mb-2.5 border border-[#ff1e38] bg-[#ff1e38]/12 px-2.5 py-1.5 text-[11px] text-[#ff8a96]">
          MANUAL OVERRIDE ACTIVE: Node forced to <strong>{state}</strong>.
        </div>
      )}

      {!result ? (
        <div className="py-8 text-center text-xs text-[#fca311]/60 leading-relaxed">
          <div className="font-bold text-[#fca311] mb-1">
            {NODE_TABS.find((t) => t.id === selectedNode)?.short} — {state}
          </div>
          Execute a MAGI deliberation directive to inspect Phase 1 analysis, risk matrix, Phase 2
          cross-node rebuttal, and cited evidence.
        </div>
      ) : (
        <div className="space-y-3 text-xs overflow-auto max-h-[380px] pr-1">
          <div className="border-b border-[#fca311]/25 pb-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-nerv-display text-2xl leading-none tracking-[0.06em] text-[#ffe3b3]">
                {result.codeName}
              </span>
              <span
                className={`px-2 py-0.5 text-[10px] font-bold tracking-[0.12em] uppercase border ${
                  state === 'AFFIRMATIVE'
                    ? 'border-[#5bf794] text-[#5bf794]'
                    : state === 'NEGATIVE' || state === 'LOCKOUT'
                      ? 'border-[#ff1e38] text-[#ff6b7a]'
                      : 'border-[#ffb703] text-[#ffb703]'
                }`}
              >
                {state} · {result.finalConfidence}%
              </span>
            </div>
            <div className="text-[10px] text-[#fca311]/70 mt-1">{result.archetype}</div>
            <div className="text-[10px] text-[#fca311]/55 mt-0.5">
              ENGINE: {result.engineLabel} · P1: {result.phase1Vote} ({result.phase1Confidence}%)
              {result.changedVote ? ' · REVISED IN P2' : ''}
            </div>
          </div>

          <div>
            <div className="text-[10px] tracking-[0.14em] text-[#fca311] uppercase mb-1">
              PHASE 1 EXECUTIVE STANCE
            </div>
            <p className="text-[#ffe3b3]/90 leading-relaxed">{result.phase1Summary}</p>
          </div>

          {result.phase1Arguments.length > 0 && (
            <div>
              <div className="text-[10px] tracking-[0.14em] text-[#5bf794] uppercase mb-1">
                KEY ARGUMENTS
              </div>
              <ul className="space-y-1 text-[#ffe3b3]/85">
                {result.phase1Arguments.map((arg, i) => (
                  <li key={i} className="leading-snug">
                    ▸ {arg}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.phase1Risks.length > 0 && (
            <div>
              <div className="text-[10px] tracking-[0.14em] text-[#ff6b7a] uppercase mb-1">
                IDENTIFIED RISKS
              </div>
              <ul className="space-y-1 text-[#ffe3b3]/80">
                {result.phase1Risks.map((risk, i) => (
                  <li key={i} className="leading-snug">
                    ▲ {risk}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.phase2Rebuttal && (
            <div className="border border-[#fca311]/35 bg-[#060606] p-2.5">
              <div className="text-[10px] tracking-[0.14em] text-[#ffb703] uppercase mb-1">
                PHASE 2 CROSS-EXAMINATION &amp; FINAL VOTE
              </div>
              <p className="text-[#ffe3b3]/90 leading-relaxed">{result.phase2Rebuttal}</p>
            </div>
          )}

          {result.citedSources.length > 0 && (
            <div>
              <div className="text-[10px] tracking-[0.14em] text-[#5bf794] uppercase mb-1">
                GROUNDED CITATIONS USED
              </div>
              <div className="text-[11px] text-[#5bf794]/85 space-y-1">
                {result.citedSources.map((src, i) => (
                  <div key={i} className="break-words">
                    • {src}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
