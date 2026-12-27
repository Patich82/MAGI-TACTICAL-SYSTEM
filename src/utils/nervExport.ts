import { jsPDF } from 'jspdf';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type {
  ConsensusStatus,
  DeliberationRecord,
  GeneratedDocument,
  MagiNodeId,
  NodeVisualState,
  OverrideNodeState,
  VerifiedPaper,
} from '../types/magi';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizePdfText(input: string): string {
  return input
    .replace(/[\u30FB\u00B7]/g, '-')
    .replace(/[\u2014\u2013]/g, '--')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2026/g, '...');
}

function slugifyFilename(base: string, ext: string): string {
  const clean = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const stamp = new Date().toISOString().slice(0, 10);
  return `${clean || 'magi_tactical_report'}_${stamp}.${ext}`;
}

export interface ConsensusReportPayload {
  deliberation: DeliberationRecord | null;
  effectiveStates: Record<MagiNodeId, NodeVisualState>;
  overrides: Record<MagiNodeId, OverrideNodeState>;
  overrideEnabled: boolean;
  effectiveConsensus: ConsensusStatus;
  effectiveConsensusLabel: string;
  activeDocNames: string[];
  verifiedEvidence: VerifiedPaper[];
  dilemmaFallback: string;
}

function consensusColorHex(status: ConsensusStatus): string {
  switch (status) {
    case 'ALL_GREEN':
      return '16A34A';
    case 'RESTRICTED_PASS':
    case 'HOLD':
      return 'D97706';
    case 'LOCKOUT':
      return 'DC2626';
    default:
      return 'B45309';
  }
}

function consensusColorRgb(status: ConsensusStatus): [number, number, number] {
  switch (status) {
    case 'ALL_GREEN':
      return [22, 163, 74];
    case 'RESTRICTED_PASS':
    case 'HOLD':
      return [217, 119, 6];
    case 'LOCKOUT':
      return [220, 38, 38];
    default:
      return [180, 83, 9];
  }
}

export function exportConsensusReportPdf(payload: ConsensusReportPayload): void {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 42;
  const maxWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      pdf.addPage();
      drawPageChrome();
      y = 74;
    }
  };

  const drawPageChrome = () => {
    // NERV top header bar
    pdf.setFillColor(12, 12, 12);
    pdf.rect(0, 0, pageWidth, 54, 'F');
    pdf.setFillColor(252, 163, 17);
    pdf.rect(0, 52, pageWidth, 3, 'F');

    pdf.setFont('courier', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(252, 163, 17);
    pdf.text('NERV // MAGI SUPERCOMPUTER SYSTEM', margin, 23);

    pdf.setFont('courier', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(235, 235, 235);
    pdf.text(
      'CODE : 127  |  FILE : TACTICAL_EVAL  |  EXT : 0256  |  EXEC_MODE : ARMED / ON  |  PRIORITY : ALPHA-1',
      margin,
      40
    );

    // Footer stripe
    pdf.setDrawColor(252, 163, 17);
    pdf.setLineWidth(0.75);
    pdf.line(margin, pageHeight - 30, pageWidth - margin, pageHeight - 30);
    pdf.setFontSize(7.5);
    pdf.setTextColor(110, 110, 110);
    pdf.text(
      `MAGI TACTICAL EVALUATION RECORD // GENERATED ${new Date().toISOString()}`,
      margin,
      pageHeight - 18
    );
  };

  drawPageChrome();
  y = 76;

  // Title & Consensus Banner
  const [cr, cg, cb] = consensusColorRgb(payload.effectiveConsensus);
  pdf.setFillColor(cr, cg, cb);
  pdf.rect(margin, y, maxWidth, 34, 'F');
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(255, 255, 255);
  pdf.text(`FINAL CONSENSUS: ${payload.effectiveConsensusLabel}`, margin + 12, y + 21);
  y += 44;

  if (payload.overrideEnabled) {
    pdf.setFillColor(30, 14, 14);
    pdf.setDrawColor(220, 38, 38);
    pdf.rect(margin, y, maxWidth, 24, 'FD');
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(255, 110, 110);
    pdf.text(
      'ALERT // OPERATOR OVERRIDE ACTIVE — ONE OR MORE MAGI NODES MANUALLY SET FOR TACTICAL SIMULATION',
      margin + 10,
      y + 15
    );
    y += 34;
  }

  // Directive Section
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(180, 83, 9);
  pdf.text('01. DIRECTIVE / EVALUATION SCOPE', margin, y);
  y += 14;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(25, 25, 25);
  const dilemmaText = sanitizePdfText(
    payload.deliberation?.dilemma || payload.dilemmaFallback || 'Emergency Tactical Simulation'
  );
  const dilemmaLines = pdf.splitTextToSize(dilemmaText, maxWidth);
  ensureSpace(dilemmaLines.length * 14 + 16);
  pdf.text(dilemmaLines, margin, y);
  y += dilemmaLines.length * 14 + 12;

  // Metadata summary
  pdf.setFont('courier', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(75, 75, 75);
  const metaLine = `ENGINE: ${payload.deliberation?.model?.toUpperCase() || 'SIMULATION'}  |  ACADEMIC GROUNDING: ${
    payload.deliberation?.academicGroundingEnabled ? 'ENABLED' : 'STANDARD'
  }  |  ACTIVE DOCS: ${payload.activeDocNames.length}  |  VERIFIED CITATIONS: ${payload.verifiedEvidence.length}`;
  pdf.text(metaLine, margin, y);
  y += 20;

  // Section 02: Tri-Node Voting Breakdown
  ensureSpace(90);
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(180, 83, 9);
  pdf.text('02. TRI-NODE VOTING BREAKDOWN', margin, y);
  y += 14;

  const nodeList: Array<{ id: MagiNodeId; label: string; role: string }> = [
    { id: 'BALTHASAR', label: 'BALTHASAR-2', role: 'MOTHER // OPERATIONAL PRAGMATIST' },
    { id: 'CASPER', label: 'CASPER-3', role: 'WOMAN // ETHICAL & HUMAN STRATEGIST' },
    { id: 'MELCHIOR', label: 'MELCHIOR-1', role: 'SCIENTIST // EMPIRICAL ANALYST' },
  ];

  for (const meta of nodeList) {
    const nodeData = payload.deliberation?.nodes?.[meta.id];
    const effective = payload.effectiveStates[meta.id];
    const overrideVal = payload.overrides[meta.id];
    const isOverridden = payload.overrideEnabled && overrideVal !== 'AUTO';

    ensureSpace(120);
    // Node header bar
    pdf.setFillColor(24, 24, 24);
    pdf.rect(margin, y, maxWidth, 22, 'F');
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(252, 163, 17);
    pdf.text(`${meta.label}  —  ${meta.role}`, margin + 8, y + 14);

    const statusBadge = isOverridden ? `${effective} [OVERRIDE]` : effective;
    if (effective === 'AFFIRMATIVE') pdf.setTextColor(91, 247, 148);
    else if (effective === 'NEGATIVE' || effective === 'LOCKOUT') pdf.setTextColor(255, 80, 95);
    else pdf.setTextColor(255, 183, 3);
    pdf.text(statusBadge, pageWidth - margin - 8, y + 14, { align: 'right' });
    y += 30;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 30, 30);

    if (nodeData) {
      const statsLine = `Phase 1: ${nodeData.phase1Vote} (${nodeData.phase1Confidence}%)  |  Phase 2 Final: ${nodeData.finalVote} (${nodeData.finalConfidence}%)  |  Engine: ${nodeData.engineLabel}`;
      pdf.setFont('courier', 'normal');
      pdf.setFontSize(8.2);
      pdf.setTextColor(80, 80, 80);
      pdf.text(statsLine, margin + 4, y);
      y += 14;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(20, 20, 20);
      pdf.text('Executive Stance:', margin + 4, y);
      y += 12;

      pdf.setFont('helvetica', 'normal');
      const sumLines = pdf.splitTextToSize(sanitizePdfText(nodeData.phase1Summary), maxWidth - 8);
      ensureSpace(sumLines.length * 12 + 12);
      pdf.text(sumLines, margin + 4, y);
      y += sumLines.length * 12 + 8;

      if (nodeData.phase1Arguments.length > 0) {
        pdf.setFont('helvetica', 'bold');
        pdf.text('Key Arguments:', margin + 4, y);
        y += 12;
        pdf.setFont('helvetica', 'normal');
        for (const arg of nodeData.phase1Arguments) {
          const lines = pdf.splitTextToSize(`- ${sanitizePdfText(arg)}`, maxWidth - 14);
          ensureSpace(lines.length * 12 + 6);
          pdf.text(lines, margin + 10, y);
          y += lines.length * 12 + 3;
        }
        y += 4;
      }

      if (nodeData.phase2Rebuttal) {
        pdf.setFont('helvetica', 'bold');
        pdf.text('Phase 2 Cross-Examination & Final Rationale:', margin + 4, y);
        y += 12;
        pdf.setFont('helvetica', 'normal');
        const rebLines = pdf.splitTextToSize(sanitizePdfText(nodeData.phase2Rebuttal), maxWidth - 8);
        ensureSpace(rebLines.length * 12 + 10);
        pdf.text(rebLines, margin + 4, y);
        y += rebLines.length * 12 + 12;
      }
    } else {
      const simNote = isOverridden
        ? `Node state manually forced to ${effective} via Authorized Operator Override Panel.`
        : 'Node currently in STANDBY awaiting live MAGI deliberation.';
      pdf.text(simNote, margin + 4, y);
      y += 18;
    }
  }

  // Section 03: Active Documents
  if (payload.activeDocNames.length > 0) {
    ensureSpace(50);
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(180, 83, 9);
    pdf.text('03. ACTIVE INGESTED CONTEXT DOCUMENTS', margin, y);
    y += 14;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 30, 30);
    for (const name of payload.activeDocNames) {
      ensureSpace(16);
      pdf.text(`• ${name}`, margin + 8, y);
      y += 14;
    }
    y += 10;
  }

  // Section 04: Verified Academic Citations (APA 7)
  ensureSpace(60);
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(180, 83, 9);
  pdf.text(
    `${payload.activeDocNames.length > 0 ? '04' : '03'}. VERIFIED ACADEMIC CITATIONS (APA 7 // CROSSREF & SEMANTIC SCHOLAR)`,
    margin,
    y
  );
  y += 16;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(25, 25, 25);

  if (payload.verifiedEvidence.length === 0) {
    pdf.text('No external academic citations attached to this deliberation.', margin + 4, y);
  } else {
    for (const paper of payload.verifiedEvidence) {
      const refLines = pdf.splitTextToSize(sanitizePdfText(paper.apa7), maxWidth - 16);
      ensureSpace(refLines.length * 12 + 10);
      pdf.text(refLines, margin + 4, y);
      y += refLines.length * 12 + 8;
    }
  }

  pdf.save(slugifyFilename('nerv_magi_consensus_report', 'pdf'));
}

export async function exportConsensusReportDocx(payload: ConsensusReportPayload): Promise<void> {
  const accentHex = consensusColorHex(payload.effectiveConsensus);
  const dilemmaText =
    payload.deliberation?.dilemma || payload.dilemmaFallback || 'Emergency Tactical Simulation';

  const nodeMetaList: Array<{ id: MagiNodeId; label: string; role: string }> = [
    { id: 'BALTHASAR', label: 'BALTHASAR・2', role: 'Mother // Operational Pragmatist' },
    { id: 'CASPER', label: 'CASPER・3', role: 'Woman // Ethical & Human Strategist' },
    { id: 'MELCHIOR', label: 'MELCHIOR・1', role: 'Scientist // Empirical Analyst' },
  ];

  const matrixRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: ['MAGI NODE', 'ARCHETYPE', 'PHASE 1', 'FINAL / ACTIVE STATE', 'CONFIDENCE'].map(
        (header) =>
          new TableCell({
            shading: { type: ShadingType.SOLID, color: '111111', fill: '111111' },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: header,
                    bold: true,
                    color: 'FCA311',
                    font: 'Consolas',
                    size: 18,
                  }),
                ],
              }),
            ],
          })
      ),
    }),
    ...nodeMetaList.map((meta) => {
      const nd = payload.deliberation?.nodes?.[meta.id];
      const eff = payload.effectiveStates[meta.id];
      const isOver = payload.overrideEnabled && payload.overrides[meta.id] !== 'AUTO';
      const voteColor =
        eff === 'AFFIRMATIVE' ? '15803D' : eff === 'NEGATIVE' || eff === 'LOCKOUT' ? 'B91C1C' : 'B45309';
      return new TableRow({
        children: [
          new TableCell({
            children: [
              new Paragraph({
                children: [new TextRun({ text: meta.label, bold: true, font: 'Consolas', size: 19 })],
              }),
            ],
          }),
          new TableCell({
            children: [
              new Paragraph({
                children: [new TextRun({ text: meta.role, font: 'Calibri', size: 19 })],
              }),
            ],
          }),
          new TableCell({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: nd ? `${nd.phase1Vote} (${nd.phase1Confidence}%)` : 'STANDBY',
                    font: 'Consolas',
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: isOver ? `${eff} [OVERRIDE]` : eff,
                    bold: true,
                    color: voteColor,
                    font: 'Consolas',
                    size: 19,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: nd ? `${nd.finalConfidence}%` : isOver ? 'MANUAL' : '—',
                    font: 'Consolas',
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
        ],
      });
    }),
  ];

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      shading: { type: ShadingType.SOLID, color: '0D0D0D', fill: '0D0D0D' },
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: 'NERV // MAGI SUPERCOMPUTER TACTICAL EVALUATION REPORT',
          bold: true,
          color: 'FCA311',
          font: 'Consolas',
          size: 28,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `CODE : 127  |  FILE : TACTICAL_EVAL  |  EXTENSION : 0256  |  EXEC_MODE : ARMED / ON  |  PRIORITY : ALPHA-1`,
          font: 'Consolas',
          size: 17,
          color: '666666',
        }),
      ],
    }),
    new Paragraph({
      shading: { type: ShadingType.SOLID, color: accentHex, fill: accentHex },
      spacing: { after: 220 },
      children: [
        new TextRun({
          text: `  FINAL CONSENSUS: ${payload.effectiveConsensusLabel}${
            payload.overrideEnabled ? '  [OPERATOR OVERRIDE ACTIVE]' : ''
          }`,
          bold: true,
          color: 'FFFFFF',
          font: 'Consolas',
          size: 24,
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 120, after: 100 },
      children: [
        new TextRun({ text: '1. Directive & Tactical Scope', bold: true, color: 'B45309' }),
      ],
    }),
    new Paragraph({
      spacing: { after: 180 },
      children: [new TextRun({ text: dilemmaText, size: 22 })],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 120, after: 100 },
      children: [
        new TextRun({ text: '2. MAGI Tri-Node Voting Matrix', bold: true, color: 'B45309' }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 6, color: 'FCA311' },
        bottom: { style: BorderStyle.SINGLE, size: 6, color: 'FCA311' },
        left: { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' },
        right: { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
        insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
      },
      rows: matrixRows,
    }),
  ];

  // Detailed node analyses
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 100 },
      children: [
        new TextRun({ text: '3. Detailed Node Deliberations', bold: true, color: 'B45309' }),
      ],
    })
  );

  for (const meta of nodeMetaList) {
    const nd = payload.deliberation?.nodes?.[meta.id];
    const eff = payload.effectiveStates[meta.id];
    const isOver = payload.overrideEnabled && payload.overrides[meta.id] !== 'AUTO';

    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 160, after: 60 },
        children: [
          new TextRun({
            text: `${meta.label} — ${meta.role} (${isOver ? `${eff} / OVERRIDE` : eff})`,
            bold: true,
            font: 'Consolas',
            size: 22,
          }),
        ],
      })
    );

    if (nd) {
      children.push(
        new Paragraph({
          spacing: { after: 80 },
          children: [
            new TextRun({ text: 'Executive Stance: ', bold: true }),
            new TextRun({ text: nd.phase1Summary }),
          ],
        })
      );
      for (const arg of nd.phase1Arguments) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun({ text: arg })],
          })
        );
      }
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 100 },
          children: [
            new TextRun({ text: 'Phase 2 Rebuttal & Final Decision: ', bold: true }),
            new TextRun({ text: nd.phase2Rebuttal }),
          ],
        })
      );
    } else {
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({
              text: isOver
                ? `State manually set to ${eff} via Authorized Operator Override Panel.`
                : 'Node currently in STANDBY.',
              italics: true,
            }),
          ],
        })
      );
    }
  }

  // Verified References (APA 7 hanging indent)
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 120 },
      children: [
        new TextRun({ text: '4. Verified References (APA 7)', bold: true, color: 'B45309' }),
      ],
    })
  );

  if (payload.verifiedEvidence.length === 0) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: 'No external academic citations attached to this deliberation.',
            italics: true,
          }),
        ],
      })
    );
  } else {
    for (const paper of payload.verifiedEvidence) {
      children.push(
        new Paragraph({
          indent: { left: 720, hanging: 720 },
          spacing: { after: 120 },
          children: [new TextRun({ text: paper.apa7, size: 21 })],
        })
      );
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 280 },
      children: [
        new TextRun({
          text: `MAGI SYSTEM LOG // ${new Date().toISOString()}`,
          font: 'Consolas',
          size: 16,
          color: '888888',
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [{ children }],
  });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, slugifyFilename('nerv_magi_consensus_report', 'docx'));
}

export function exportSynthesizedDocPdf(doc: GeneratedDocument): void {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 46;
  const maxWidth = pageWidth - margin * 2;
  let y = 0;

  const drawChrome = () => {
    pdf.setFillColor(10, 10, 10);
    pdf.rect(0, 0, pageWidth, 48, 'F');
    pdf.setFillColor(252, 163, 17);
    pdf.rect(0, 46, pageWidth, 2.5, 'F');
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(252, 163, 17);
    pdf.text(`NERV // MAGI DOCUMENT SYNTHESIS — ${doc.template}`, margin, 22);
    pdf.setFont('courier', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(220, 220, 220);
    pdf.text(`CONSENSUS: ${doc.consensusTag}  |  GROUNDED SOURCES: ${doc.groundedSourceCount}`, margin, 36);
  };

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      pdf.addPage();
      drawChrome();
      y = 70;
    }
  };

  drawChrome();
  y = 74;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(15, 15, 15);
  const titleLines = pdf.splitTextToSize(sanitizePdfText(doc.title), maxWidth);
  pdf.text(titleLines, margin, y);
  y += titleLines.length * 20 + 4;

  pdf.setFont('courier', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(150, 75, 0);
  pdf.text(sanitizePdfText(doc.subtitle), margin, y);
  y += 22;

  // Executive Summary
  pdf.setFillColor(248, 245, 240);
  const sumLines = pdf.splitTextToSize(sanitizePdfText(doc.executiveSummary), maxWidth - 20);
  const sumBoxHeight = sumLines.length * 13 + 26;
  ensureSpace(sumBoxHeight + 12);
  pdf.rect(margin, y, maxWidth, sumBoxHeight, 'F');
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(180, 83, 9);
  pdf.text('ABSTRACT / EXECUTIVE SUMMARY', margin + 10, y + 14);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(30, 30, 30);
  pdf.text(sumLines, margin + 10, y + 28);
  y += sumBoxHeight + 18;

  for (const section of doc.sections) {
    ensureSpace(46);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11.5);
    pdf.setTextColor(20, 20, 20);
    pdf.text(sanitizePdfText(section.heading), margin, y);
    y += 16;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(35, 35, 35);
    const bodyParagraphs = section.body.split(/\n+/).filter(Boolean);
    for (const para of bodyParagraphs) {
      const lines = pdf.splitTextToSize(sanitizePdfText(para), maxWidth);
      ensureSpace(lines.length * 13.5 + 10);
      pdf.text(lines, margin, y);
      y += lines.length * 13.5 + 8;
    }
    y += 8;
  }

  if (doc.referencesApa7.length > 0) {
    ensureSpace(46);
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(180, 83, 9);
    pdf.text('REFERENCES (APA 7)', margin, y);
    y += 16;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(25, 25, 25);
    for (const ref of doc.referencesApa7) {
      const lines = pdf.splitTextToSize(sanitizePdfText(ref), maxWidth - 10);
      ensureSpace(lines.length * 12 + 10);
      pdf.text(lines, margin, y);
      y += lines.length * 12 + 8;
    }
  }

  pdf.save(slugifyFilename(doc.title, 'pdf'));
}

export async function exportSynthesizedDocDocx(doc: GeneratedDocument): Promise<void> {
  const children: Paragraph[] = [
    new Paragraph({
      shading: { type: ShadingType.SOLID, color: '0D0D0D', fill: '0D0D0D' },
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: `NERV // MAGI DOCUMENT SYNTHESIS  |  ${doc.template}`,
          bold: true,
          color: 'FCA311',
          font: 'Consolas',
          size: 20,
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 80 },
      children: [new TextRun({ text: doc.title, bold: true })],
    }),
    new Paragraph({
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `${doc.subtitle}  |  CONSENSUS: ${doc.consensusTag}`,
          font: 'Consolas',
          color: 'B45309',
          size: 19,
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 80 },
      children: [new TextRun({ text: 'Abstract / Executive Summary', bold: true })],
    }),
    new Paragraph({
      spacing: { after: 180 },
      children: [new TextRun({ text: doc.executiveSummary })],
    }),
  ];

  for (const section of doc.sections) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 160, after: 80 },
        children: [new TextRun({ text: section.heading, bold: true })],
      })
    );
    for (const para of section.body.split(/\n+/).filter(Boolean)) {
      children.push(
        new Paragraph({
          spacing: { after: 120 },
          children: [new TextRun({ text: para })],
        })
      );
    }
  }

  if (doc.referencesApa7.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 200, after: 100 },
        children: [new TextRun({ text: 'References (APA 7)', bold: true })],
      })
    );
    for (const ref of doc.referencesApa7) {
      children.push(
        new Paragraph({
          indent: { left: 720, hanging: 720 },
          spacing: { after: 120 },
          children: [new TextRun({ text: ref })],
        })
      );
    }
  }

  const wordDoc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(wordDoc);
  triggerDownload(blob, slugifyFilename(doc.title, 'docx'));
}

export function exportSynthesizedDocMarkdown(doc: GeneratedDocument): void {
  const md = [
    `# ${doc.title}`,
    `> **${doc.subtitle}** | Consensus: \`${doc.consensusTag}\` | Grounded Sources: ${doc.groundedSourceCount}`,
    '',
    '## Abstract / Executive Summary',
    doc.executiveSummary,
    '',
    ...doc.sections.flatMap((s) => [`## ${s.heading}`, s.body, '']),
    ...(doc.referencesApa7.length > 0
      ? ['## References (APA 7)', ...doc.referencesApa7.map((r) => `- ${r}`)]
      : []),
  ].join('\n');

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, slugifyFilename(doc.title, 'md'));
}
