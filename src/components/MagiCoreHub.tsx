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
        statusText: 'HOLD // SUSPENDED',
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
    title: string,
    subtitle: string,
    clipClass: string,
    theme: NodeTheme,
    positionClass: string
  ) => {
    const result = nodeResults[nodeId];
    const isSelected = selectedNode === nodeId;
    const isManual = overrideEnabled && overrides[nodeId] !== 'AUTO';

    return (
      <button
        type="button"
        onClick={() => onSelectNode(nodeId)}
        aria-pressed={isSelected}
        aria-label={`Inspect ${title} node (${theme.statusText})`}
        className={`group cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-white transition-transform duration-150 hover:scale-[1.015] ${positionClass}`}
      >
        {/* Outer beveled border polygon */}
        <div
          className={`relative w-full h-full ${clipClass} ${theme.borderBg} transition-colors duration-200`}
        >
          {/* Inner inset polygon (3px crisp beveled border) */}
          <div
            className={`absolute inset-[3px] ${clipClass} ${theme.innerBg} ${theme.animClass} flex flex-col items-center justify-center px-4 py-3 transition-colors duration-200`}
          >
            {/* Selection corner reticle */}
            {isSelected && (
              <span className="text-[10px] tracking-[0.22em] font-nerv-mono uppercase opacity-90 mb-0.5">
                [ ACTIVE INSPECT ]
              </span>
            )}

            <span
              className={`font-nerv-display text-3xl sm:text-4xl lg:text-[44px] font-bold leading-none tracking-[0.06em] ${
                nodeStates[nodeId] === 'LOCKOUT' ? '' : theme.textClass
              }`}
            >
              {title}
            </span>

            <span
              className={`font-nerv-mono text-[10px] sm:text-[11px] tracking-[0.14em] uppercase mt-1 ${
                nodeStates[nodeId] === 'LOCKOUT' ? '' : theme.subtextClass
              }`}
            >
              {subtitle}
            </span>

            {/* Explicit non-hue-only status readout */}
            <div
              className={`mt-2 px-2.5 py-0.5 border text-[11px] sm:text-xs font-nerv-mono font-bold tracking-[0.16em] uppercase ${
                nodeStates[nodeId] === 'STANDBY' || nodeStates[nodeId] === 'HOLD'
                  ? 'border-current'
                  : 'border-[#060606] bg-[#060606]/10'
              } ${nodeStates[nodeId] === 'LOCKOUT' ? '' : theme.textClass}`}
            >
              {theme.statusText}
              {result && !isManual && nodeStates[nodeId] !== 'DELIBERATING' && nodeStates[nodeId] !== 'STANDBY'
                ? ` · ${result.finalConfidence}%`
                : ''}
            </div>

            {isManual && (
              <span
                className={`mt-1 text-[10px] font-nerv-mono tracking-[0.18em] font-bold uppercase ${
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
      </button>
    );
  };

  return (
    <div className="relative w-full max-w-[760px] mx-auto select-none">
      {/* Aspect-locked tactical stage so all 3 polygons and circuit traces interlock cleanly */}
      <div className="relative w-full h-[430px] sm:h-[470px]">
        {/* 3px Circuit Trace Layer connecting central MAGI plate to all 3 supercomputer nodes */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 760 470"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* Vertical trace: MAGI core -> BALTHASAR-2 */}
          <line
            x1="380"
            y1="230"
            x2="380"
            y2="188"
            stroke={balthasar.circuitStroke}
            strokeWidth="3"
          />
          <line
            x1="366"
            y1="230"
            x2="366"
            y2="195"
            stroke={balthasar.circuitStroke}
            strokeWidth="1.5"
            strokeOpacity="0.65"
          />
          <line
            x1="394"
            y1="230"
            x2="394"
            y2="195"
            stroke={balthasar.circuitStroke}
            strokeWidth="1.5"
            strokeOpacity="0.65"
          />

          {/* Diagonal/stepped trace: MAGI core -> CASPER-3 (Bottom Left) */}
          <polyline
            points="330,262 292,262 260,295"
            fill="none"
            stroke={casper.circuitStroke}
            strokeWidth="3"
          />
          <line
            x1="330"
            y1="274"
            x2="282"
            y2="310"
            stroke={casper.circuitStroke}
            strokeWidth="1.5"
            strokeOpacity="0.65"
          />

          {/* Diagonal/stepped trace: MAGI core -> MELCHIOR-1 (Bottom Right) */}
          <polyline
            points="430,262 468,262 500,295"
            fill="none"
            stroke={melchior.circuitStroke}
            strokeWidth="3"
          />
          <line
            x1="430"
            y1="274"
            x2="478"
            y2="310"
            stroke={melchior.circuitStroke}
            strokeWidth="1.5"
            strokeOpacity="0.65"
          />

          {/* Subtle tactical crosshair calibration ticks */}
          <line x1="20" y1="235" x2="54" y2="235" stroke="#fca311" strokeWidth="1" strokeOpacity="0.4" />
          <line x1="706" y1="235" x2="740" y2="235" stroke="#fca311" strokeWidth="1" strokeOpacity="0.4" />
          <circle cx="380" cy="256" r="68" fill="none" stroke="#fca311" strokeWidth="1" strokeOpacity="0.22" strokeDasharray="4 4" />
        </svg>

        {/* BALTHASAR・2 — Top Center */}
        {renderNodePolygon(
          'BALTHASAR',
          'BALTHASAR・2',
          'MOTHER // GEMINI CORE',
          'clip-balthasar',
          balthasar,
          'absolute top-0 left-1/2 -translate-x-1/2 w-[264px] sm:w-[310px] h-[182px] sm:h-[196px]'
        )}

        {/* CASPER・3 — Bottom Left */}
        {renderNodePolygon(
          'CASPER',
          'CASPER・3',
          'WOMAN // KIMI-COMPAT',
          'clip-casper',
          casper,
          'absolute bottom-0 left-0 sm:left-2 w-[47.5%] sm:w-[330px] h-[194px] sm:h-[208px]'
        )}

        {/* MELCHIOR・1 — Bottom Right */}
        {renderNodePolygon(
          'MELCHIOR',
          'MELCHIOR・1',
          'SCIENTIST // DEEPSEEK-COMPAT',
          'clip-melchior',
          melchior,
          'absolute bottom-0 right-0 sm:right-2 w-[47.5%] sm:w-[330px] h-[194px] sm:h-[208px]'
        )}

        {/* CENTRAL CORE PLATE: Orange MAGI Hub */}
        <div className="absolute left-1/2 top-[54%] -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none">
          <div className="bg-[#fca311] p-[3px] shadow-[0_0_24px_rgba(252,163,17,0.35)]">
            <div className="bg-[#060606] border border-[#fca311] px-5 py-2 flex flex-col items-center justify-center min-w-[106px]">
              <span className="font-nerv-display text-3xl sm:text-4xl font-bold leading-none tracking-[0.14em] text-[#fca311]">
                MAGI
              </span>
              <span className="text-[9px] font-nerv-mono tracking-[0.18em] text-[#fca311]/80 uppercase">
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
