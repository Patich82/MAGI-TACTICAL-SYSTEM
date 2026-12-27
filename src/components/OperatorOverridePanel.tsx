import React, { useState } from 'react';
import { ShieldAlert, RotateCcw, Lock, Unlock } from 'lucide-react';
import type { MagiNodeId, OverrideNodeState } from '../types/magi';

interface OperatorOverridePanelProps {
  overrideEnabled: boolean;
  onToggleOverrideEnabled: (enabled: boolean) => void;
  overrides: Record<MagiNodeId, OverrideNodeState>;
  onChangeNodeOverride: (nodeId: MagiNodeId, state: OverrideNodeState) => void;
  onResetAll: () => void;
}

const NODE_META: Array<{ id: MagiNodeId; label: string; sub: string }> = [
  { id: 'MELCHIOR', label: 'MELCHIOR・1', sub: 'SCIENTIST' },
  { id: 'BALTHASAR', label: 'BALTHASAR・2', sub: 'MOTHER' },
  { id: 'CASPER', label: 'CASPER・3', sub: 'WOMAN' },
];

const OVERRIDE_OPTIONS: Array<{
  value: OverrideNodeState;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'AFFIRMATIVE',
    label: 'AFFIRM',
    activeClass: 'bg-[#5bf794] text-[#060606] border-[#5bf794] font-bold',
  },
  {
    value: 'HOLD',
    label: 'HOLD',
    activeClass: 'bg-[#ffb703] text-[#060606] border-[#ffb703] font-bold',
  },
  {
    value: 'NEGATIVE',
    label: 'NEGATE',
    activeClass: 'bg-[#ff1e38] text-white border-[#ff1e38] font-bold',
  },
  {
    value: 'AUTO',
    label: 'AUTO',
    activeClass: 'bg-[#fca311] text-[#060606] border-[#fca311] font-bold',
  },
];

export const OperatorOverridePanel: React.FC<OperatorOverridePanelProps> = ({
  overrideEnabled,
  onToggleOverrideEnabled,
  overrides,
  onChangeNodeOverride,
  onResetAll,
}) => {
  const [authConfirmOpen, setAuthConfirmOpen] = useState(false);

  const handleToggleInterlock = () => {
    if (overrideEnabled) {
      onToggleOverrideEnabled(false);
      setAuthConfirmOpen(false);
    } else {
      setAuthConfirmOpen(true);
    }
  };

  const handleAuthorize = () => {
    onToggleOverrideEnabled(true);
    setAuthConfirmOpen(false);
  };

  const applyPreset = (preset: 'ALL_GREEN' | 'SPLIT' | 'LOCKOUT' | 'HOLD_ALL') => {
    if (!overrideEnabled) return;
    if (preset === 'ALL_GREEN') {
      onChangeNodeOverride('MELCHIOR', 'AFFIRMATIVE');
      onChangeNodeOverride('BALTHASAR', 'AFFIRMATIVE');
      onChangeNodeOverride('CASPER', 'AFFIRMATIVE');
    } else if (preset === 'SPLIT') {
      onChangeNodeOverride('MELCHIOR', 'AFFIRMATIVE');
      onChangeNodeOverride('BALTHASAR', 'AFFIRMATIVE');
      onChangeNodeOverride('CASPER', 'NEGATIVE');
    } else if (preset === 'LOCKOUT') {
      onChangeNodeOverride('MELCHIOR', 'NEGATIVE');
      onChangeNodeOverride('BALTHASAR', 'AFFIRMATIVE');
      onChangeNodeOverride('CASPER', 'NEGATIVE');
    } else if (preset === 'HOLD_ALL') {
      onChangeNodeOverride('MELCHIOR', 'HOLD');
      onChangeNodeOverride('BALTHASAR', 'HOLD');
      onChangeNodeOverride('CASPER', 'HOLD');
    }
  };

  return (
    <section
      aria-label="Operator Override Control"
      className={`border p-3 transition-colors ${
        overrideEnabled
          ? 'border-[#ff1e38] bg-[#140708]'
          : 'border-[#fca311]/50 bg-[#0a0a0a]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#fca311]/30">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldAlert
            className={`w-4 h-4 shrink-0 ${overrideEnabled ? 'text-[#ff1e38]' : 'text-[#fca311]'}`}
          />
          <h3 className="font-nerv-display text-xl leading-none tracking-[0.1em] uppercase truncate">
            OPERATOR OVERRIDE
          </h3>
        </div>

        <button
          type="button"
          onClick={handleToggleInterlock}
          className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-nerv-mono tracking-[0.12em] uppercase border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
            overrideEnabled
              ? 'bg-[#ff1e38] text-white border-[#ff1e38] hover:bg-[#ff1e38]/85'
              : 'border-[#fca311] text-[#fca311] hover:bg-[#fca311] hover:text-[#060606]'
          }`}
        >
          {overrideEnabled ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          {overrideEnabled ? 'ENGAGED' : 'UNLOCK'}
        </button>
      </div>

      {/* Clearance confirmation step when unlocking safety cover */}
      {authConfirmOpen && !overrideEnabled && (
        <div className="mt-2.5 border border-[#ff1e38] bg-[#1b080a] p-2.5 text-xs">
          <p className="text-[#ff6b7a] leading-snug mb-2">
            AUTHORIZED COMMANDER CLEARANCE REQUIRED. Engaging manual override forces MAGI node
            states for emergency tactical simulation.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAuthorize}
              className="px-3 py-1 bg-[#ff1e38] text-white font-bold text-[11px] tracking-[0.14em] uppercase cursor-pointer hover:bg-[#e11d34]"
            >
              CONFIRM OVERRIDE
            </button>
            <button
              type="button"
              onClick={() => setAuthConfirmOpen(false)}
              className="px-3 py-1 border border-[#fca311]/60 text-[#fca311] text-[11px] tracking-[0.12em] uppercase cursor-pointer hover:bg-[#fca311]/10"
            >
              CANCEL
            </button>
          </div>
        </div>
      )}

      {/* Node toggles */}
      <div className="mt-2.5 space-y-2">
        {NODE_META.map((node) => {
          const current = overrides[node.id];
          return (
            <div key={node.id} className="space-y-1">
              <div className="flex items-center justify-between text-[11px] tracking-[0.12em]">
                <span className="font-bold text-[#fca311]">{node.label}</span>
                <span className="text-[#fca311]/65">{node.sub}</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {OVERRIDE_OPTIONS.map((opt) => {
                  const isActive = overrideEnabled && current === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!overrideEnabled}
                      onClick={() => onChangeNodeOverride(node.id, opt.value)}
                      className={`py-1.5 text-[10px] font-nerv-mono tracking-[0.1em] uppercase border transition-colors ${
                        !overrideEnabled
                          ? 'border-[#fca311]/20 text-[#fca311]/35 cursor-not-allowed'
                          : isActive
                            ? opt.activeClass
                            : 'border-[#fca311]/40 text-[#fca311]/80 hover:border-[#fca311] hover:bg-[#fca311]/10 cursor-pointer'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Emergency simulation presets + reset */}
      {overrideEnabled && (
        <div className="mt-3 pt-2.5 border-t border-[#ff1e38]/40 space-y-2">
          <div className="text-[10px] tracking-[0.14em] text-[#ff8a96] uppercase">
            QUICK SIMULATION SCENARIOS
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('ALL_GREEN')}
              className="py-1 px-2 border border-[#5bf794]/60 text-[#5bf794] text-[10px] tracking-[0.1em] uppercase hover:bg-[#5bf794]/15 cursor-pointer"
            >
              3/3 ALL GREEN
            </button>
            <button
              type="button"
              onClick={() => applyPreset('SPLIT')}
              className="py-1 px-2 border border-[#ffb703]/60 text-[#ffb703] text-[10px] tracking-[0.1em] uppercase hover:bg-[#ffb703]/15 cursor-pointer"
            >
              2-1 SPLIT PASS
            </button>
            <button
              type="button"
              onClick={() => applyPreset('LOCKOUT')}
              className="py-1 px-2 border border-[#ff1e38]/70 text-[#ff1e38] text-[10px] tracking-[0.1em] uppercase hover:bg-[#ff1e38]/15 cursor-pointer"
            >
              LOCKOUT ALERT
            </button>
            <button
              type="button"
              onClick={() => applyPreset('HOLD_ALL')}
              className="py-1 px-2 border border-[#fca311]/60 text-[#fca311] text-[10px] tracking-[0.1em] uppercase hover:bg-[#fca311]/15 cursor-pointer"
            >
              ALL HOLD
            </button>
          </div>
          <button
            type="button"
            onClick={onResetAll}
            className="w-full py-1.5 flex items-center justify-center gap-1.5 border border-[#fca311]/60 text-[#fca311] text-[11px] tracking-[0.14em] uppercase hover:bg-[#fca311] hover:text-[#060606] cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            RETURN ALL NODES TO AUTO
          </button>
        </div>
      )}
    </section>
  );
};
