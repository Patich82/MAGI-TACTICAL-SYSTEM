import React from 'react';
import type {
  MagiNodeId,
  NodeDeliberationResult,
  NodeVisualState,
  OverrideNodeState,
} from '../types/magi';

interface MagiCoreHubProps {
  nodeStates: Record<MagiNodeId, NodeVisualState>;
  nodeResults: Partial<Record<MagiNodeId, NodeDeliberationResult>>;
  overrides: Record<MagiNodeId, OverrideNodeState>;
  overrideEnabled: boolean;
  selectedNode: MagiNodeId;
  onSelectNode: (nodeId: MagiNodeId) => void;
  phaseStatusLabel: string;
}

interface NodeTheme {
  borderBg: string;
  innerBg: string;
  textClass: string;
  subtextClass: string;
  statusText: string;
  circuitStroke: string;
  animClass: string;
}

function getNodeTheme(state: NodeVisualState): NodeTheme {
  switch (state) {
    case 'DELIBERATING':
      return {
        borderBg: 'bg-[#ffb703]',
        innerBg: 'bg-[#ffb703]',
        textClass: 'text-[#060606]',
        subtextClass: 'text-[#060606]/85',
        statusText: 'DELIBERATING',
        circuitStroke: '#ffb703',
        animClass: 'animate-magi-deliberating',
      };
    case 'AFFIRMATIVE':
      return {
        borderBg: 'bg-[#5bf794]',
        innerBg: 'bg-[#5bf794]',
        textClass: 'text-[#060606]',
        subtextClass: 'text-[#060606]/85',
        statusText: 'AFFIRMATIVE',
        circuitStroke: '#5bf794',
        animClass: '',
      };
    case 'NEGATIVE':
      return {
        borderBg: 'bg-[#ff1e38]',
        innerBg: 'bg-[#ff1e38]',
        textClass: 'text-[#060606]',
        subtextClass: 'text-white',
        statusText: 'NEGATIVE',
        circuitStroke: '#ff1e38',
        animClass: '',
      };
    case 'HOLD':
      return {
        borderBg: 'bg-[#ffb703]',
        innerBg: 'bg-[#2a1d04]',
        textClass: 'text-[#ffb703]',
        subtextClass: 'text-[#ffb703]/90',
        statusText: 'HOLD',
        circuitStroke: '#ffb703',
        animClass: 'animate-magi-hold',
      };
    case 'LOCKOUT':
      return {
        borderBg: 'bg-[#ff1e38]',
        innerBg: 'bg-[#ff1e38]',
        textClass: 'text-[#060606]',
        subtextClass: 'text-current',
        statusText: 'LOCKOUT / DISCORD',
        circuitStroke: '#ff1e38',
        animClass: 'animate-magi-lockout',
      };
    case 'STANDBY':
    default:
      return {
        borderBg: 'bg-[#fca311]',
        innerBg: 'bg-[#0a0a0a]',
        textClass: 'text-[#fca311]',
        subtextClass: 'text-[#fca311]/75',
        statusText: 'STANDBY',
        circuitStroke: '#fca311',
        animClass: '',
      };
  }
}

export const MagiCoreHub: React.FC<MagiCoreHubProps> = ({
  nodeStates,
  nodeResults,
  overrides,
  overrideEnabled,
  selectedNode,
  onSelectNode,
  phaseStatusLabel,
}) => {
  const balthasar = getNodeTheme(nodeStates.BALTHASAR);
  const casper = getNodeTheme(nodeStates.CASPER);
  const melchior = getNodeTheme(nodeStates.MELCHIOR);

  const renderNodePolygon = (
    nodeId: MagiNodeId,
    name: string,
    unitNumber: string,
    subtitle: string,
    clipClass: string,
    theme: NodeTheme,
    positionClass: string,
    opticalPaddingClass: string
  ) => {
    const result = nodeResults[nodeId];
    const isSelected = selectedNode === nodeId;
    const isManual = overrideEnabled && overrides[nodeId] !== 'AUTO';

    return (
      <button
        type="button"
        onClick={() => onSelectNode(nodeId)}
        aria-pressed={isSelected}
        aria-label={`Inspect ${name}-${unitNumber} node (${theme.statusText})`}
        className={`group cursor-pointer text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white transition-transform duration-150 hover:scale-[1.015] ${positionClass}`}
      >
        {/* Outer beveled border polygon */}
        <div
          className={`relative w-full h-full ${clipClass} ${theme.borderBg} transition-colors duration-200`}
        >
          {/* Inner inset polygon (exact 3px beveled border around all diagonal edges) */}
          <div
            className={`absolute inset-[3px] ${clipClass} ${theme.innerBg} ${theme.animClass} flex flex-col items-center justify-center transition-colors duration-200 ${opticalPaddingClass}`}
          >
            {/* Fixed-height inspect reticle slot so all 3 nodes stay vertically symmetrical */}
            <div className="h-3.5 flex items-center justify-center">
              {isSelected ? (
                <span className="text-[9px] sm:text-[10px] tracking-[0.18em] font-nerv-mono uppercase opacity-90 whitespace-nowrap">
                  [ ACTIVE INSPECT ]
                </span>
              ) : (
                <span className="text-[9px] sm:text-[10px] tracking-[0.18em] font-nerv-mono uppercase opacity-0 select-none">
                  [ ACTIVE INSPECT ]
                </span>
              )}
            </div>

            {/* Single-line guaranteed node title with native Teko condensed glyphs */}
            <span
              className={`font-nerv-display text-[26px] sm:text-[32px] xl:text-[38px] font-bold leading-none tracking-[0.06em] whitespace-nowrap mt-0.5 inline-flex items-center justify-center ${
                nodeStates[nodeId] === 'LOCKOUT' ? '' : theme.textClass
              }`}
            >
              <span>{name}</span>
              <span className="mx-1.5 opacity-85" aria-hidden="true">
                ·
              </span>
              <span>{unitNumber}</span>
            </span>

            {/* Single-line symmetrical archetype subtitle */}
            <span
              className={`font-nerv-mono text-[9px] sm:text-[10px] tracking-[0.1em] uppercase mt-1 whitespace-nowrap ${
                nodeStates[nodeId] === 'LOCKOUT' ? '' : theme.subtextClass
              }`}
            >
              {subtitle}
            </span>

            {/* Explicit non-hue-only status readout */}
            <div
              className={`mt-2 px-2.5 py-0.5 border text-[10px] sm:text-[11px] font-nerv-mono font-bold tracking-[0.14em] uppercase whitespace-nowrap ${
                nodeStates[nodeId] === 'STANDBY' || nodeStates[nodeId] === 'HOLD'
                  ? 'border-current'
                  : 'border-[#060606] bg-[#060606]/10'
              } ${nodeStates[nodeId] === 'LOCKOUT' ? '' : theme.textClass}`}
            >
              {theme.statusText}
              {result &&
              !isManual &&
              nodeStates[nodeId] !== 'DELIBERATING' &&
              nodeStates[nodeId] !== 'STANDBY'
                ? ` · ${result.finalConfidence}%`
                : ''}
            </div>

            {/* Fixed-height manual override badge slot */}
            <div className="h-3.5 mt-0.5 flex items-center justify-center">
              {isManual && (
                <span
                  className={`text-[9px] font-nerv-mono tracking-[0.16em] font-bold uppercase whitespace-nowrap ${
                    nodeStates[nodeId] === 'HOLD' || nodeStates[nodeId] === 'LOCKOUT'
                      ? 'text-[#ffb703]'
                      : 'text-[#060606]'
                  }`}
                >
                  MANUAL OVERRIDE
                </span>
              )}
            </div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="relative w-full max-w-[660px] mx-auto select-none">
      {/* Mathematically proportional 640:440 tactical stage — zero overlap at every viewport width */}
      <div className="relative w-full aspect-[640/440]">
        {/* Exact 1:1 coordinate SVG circuit layer (viewBox matches 640x440 container ratio) */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 640 440"
          aria-hidden="true"
        >
          {/* Symmetrical tactical guide circle around central MAGI hub */}
          <circle
            cx="320"
            cy="228"
            r="56"
            fill="none"
            stroke="#fca311"
            strokeWidth="1"
            strokeOpacity="0.24"
            strokeDasharray="4 4"
          />

          {/* Symmetrical horizontal flanking calibration ticks */}
          <line x1="16" y1="228" x2="72" y2="228" stroke="#fca311" strokeWidth="1" strokeOpacity="0.38" />
          <line x1="568" y1="228" x2="624" y2="228" stroke="#fca311" strokeWidth="1" strokeOpacity="0.38" />
          <line x1="320" y1="264" x2="320" y2="432" stroke="#fca311" strokeWidth="1" strokeOpacity="0.22" strokeDasharray="3 4" />

          {/* 3px Primary + Dual Auxiliary Circuit Bus: MAGI Core -> BALTHASAR-2 (y=180) */}
          <line x1="320" y1="198" x2="320" y2="178" stroke={balthasar.circuitStroke} strokeWidth="3" />
          <line
            x1="306"
            y1="198"
            x2="306"
            y2="178"
            stroke={balthasar.circuitStroke}
            strokeWidth="1.5"
            strokeOpacity="0.6"
          />
          <line
            x1="334"
            y1="198"
            x2="334"
            y2="178"
            stroke={balthasar.circuitStroke}
            strokeWidth="1.5"
            strokeOpacity="0.6"
          />

          {/* 3px Symmetrical Circuit Bus: MAGI Core -> CASPER-3 Chamfer Midpoint (260, 280) */}
          <line x1="278" y1="256" x2="258" y2="282" stroke={casper.circuitStroke} strokeWidth="3" />
          <line
            x1="266"
            y1="252"
            x2="248"
            y2="275"
            stroke={casper.circuitStroke}
            strokeWidth="1.5"
            strokeOpacity="0.6"
          />

          {/* 3px Symmetrical Mirror Circuit Bus: MAGI Core -> MELCHIOR-1 Chamfer Midpoint (380, 280) */}
          <line x1="362" y1="256" x2="382" y2="282" stroke={melchior.circuitStroke} strokeWidth="3" />
          <line
            x1="374"
            y1="252"
            x2="392"
            y2="275"
            stroke={melchior.circuitStroke}
            strokeWidth="1.5"
            strokeOpacity="0.6"
          />
        </svg>

        {/* BALTHASAR · 2 — Top Center (width 48%, height 41%, centered at x=50%) */}
        {renderNodePolygon(
          'BALTHASAR',
          'BALTHASAR',
          '2',
          'MOTHER // GEMINI CORE',
          'clip-balthasar',
          balthasar,
          'absolute top-0 left-1/2 -translate-x-1/2 w-[48%] h-[41%] z-10',
          'px-3 pt-3 pb-7'
        )}

        {/* CASPER · 3 — Bottom Left (width 46.5%, height 44%, mirrored with MELCHIOR) */}
        {renderNodePolygon(
          'CASPER',
          'CASPER',
          '3',
          'WOMAN // KIMI-COMPAT',
          'clip-casper',
          casper,
          'absolute bottom-0 left-0 w-[46.5%] h-[44%] z-10',
          'px-3 pt-7 pb-3'
        )}

        {/* MELCHIOR · 1 — Bottom Right (width 46.5%, height 44%, exact mirror of CASPER) */}
        {renderNodePolygon(
          'MELCHIOR',
          'MELCHIOR',
          '1',
          'SCIENTIST // DEEPSEEK',
          'clip-melchior',
          melchior,
          'absolute bottom-0 right-0 w-[46.5%] h-[44%] z-10',
          'px-3 pt-7 pb-3'
        )}

        {/* CENTRAL CORE PLATE: Symmetrically centered Orange MAGI Hub */}
        <div className="absolute left-1/2 top-[51.8%] -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none">
          <div className="bg-[#fca311] p-[3px] shadow-[0_0_22px_rgba(252,163,17,0.32)]">
            <div className="bg-[#060606] border border-[#fca311] px-5 py-1.5 flex flex-col items-center justify-center min-w-[112px] sm:min-w-[124px]">
              <span className="font-nerv-display text-3xl sm:text-[34px] font-bold leading-none tracking-[0.14em] text-[#fca311]">
                MAGI
              </span>
              <span className="text-[9px] font-nerv-mono tracking-[0.18em] text-[#fca311]/80 uppercase mt-0.5">
                CORE-01
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Live Phase Telemetry Strip directly beneath hub */}
      <div className="mt-3 flex items-center justify-between border-t border-b border-[#fca311]/40 py-1.5 px-2 text-[11px] font-nerv-mono tracking-[0.12em]">
        <span className="text-[#fca311]/80 truncate">
          BUS_SIGNAL : <strong className="text-[#fca311]">{phaseStatusLabel}</strong>
        </span>
        <span className="text-[#fca311]/70 shrink-0 ml-3">
          CLICK ANY NODE TO INSPECT VERDICT
        </span>
      </div>
    </div>
  );
};
