import 'dotenv/config';
import express from 'express';
import path from 'path';
import crypto from 'crypto';
import mammoth from 'mammoth';
import { Type } from '@google/genai';
import {
  formatGeminiError,
  getGeminiClient,
  resolveAllowedModel,
  safeParseJson,
  withRetry,
} from './server/gemini.ts';
import {
  buildApa7Citation,
  computeTokenOverlap,
  formatVerifiedEvidenceBlock,
  mapWithConcurrency,
  searchAcademicEvidence,
  searchCrossRef,
  searchSemanticScholar,
} from './server/academic.ts';
import { runMagiDeliberationStream, type ActiveDocContext } from './server/magiEngine.ts';
import type {
  AuditedCitation,
  CitationAuditReport,
  CitationTrafficLight,
  GeneratedDocument,
  IngestedDocument,
  SynthesisTemplate,
  VerifiedPaper,
} from './src/types/magi.ts';

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_EXTENSIONS = new Set(['pdf', 'docx', 'txt', 'md']);
const ALLOWED_TEMPLATES = new Set<SynthesisTemplate>([
  'TACTICAL_BRIEFING',
  'ACADEMIC_SYNTHESIS_APA7',
  'EXECUTIVE_MEMORANDUM',
  'RESEARCH_PROPOSAL',
]);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '28mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      system: 'MAGI_TACTICAL_CORE',
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  });

  // MODULE A: Multimodal Document Ingestion (.pdf, .docx, .txt, .md)
  app.post('/api/documents/ingest', async (req, res) => {
    try {
      const { filename, base64Data, textContent, model } = req.body as {
        filename?: string;
        base64Data?: string;
        textContent?: string;
        model?: string;
      };

      if (!filename || typeof filename !== 'string') {
        return res.status(400).json({ error: 'A valid filename is required.' });
      }

      const safeFilename = path.basename(filename).replace(/[^\w.\-\s()]/g, '_').slice(0, 140);
      const ext = safeFilename.split('.').pop()?.toLowerCase() ?? '';
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        return res
          .status(400)
          .json({ error: 'Unsupported format. Allowed formats: .pdf, .docx, .txt, .md' });
      }

      const selectedModel = resolveAllowedModel(model);
      const ai = getGeminiClient();

      let rawText = '';
      let sizeBytes = 0;
      let summary = '';
      let tablesCount = 0;
      let keyTopics: string[] = [];

      if (ext === 'pdf') {
        if (!base64Data || typeof base64Data !== 'string') {
          return res.status(400).json({ error: 'PDF upload requires base64Data payload.' });
        }
        const buffer = Buffer.from(base64Data, 'base64');
        sizeBytes = buffer.byteLength;
        if (sizeBytes > 20 * 1024 * 1024) {
          return res.status(413).json({ error: 'PDF exceeds 20 MB tactical ingest limit.' });
        }

        const response = await withRetry(() =>
          ai.models.generateContent({
            model: selectedModel,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: base64Data,
                  },
                },
                {
                  text: `Analyze this PDF document (${safeFilename}) completely, including all body prose, headings, footnotes, citations/references, and tabular data (convert tables into clean Markdown tables). Return JSON with:\n- summary: concise 3-4 sentence executive abstract\n- extractedText: comprehensive structured text extraction preserving tables and references verbatim\n- tablesCount: integer number of tables detected\n- keyTopics: array of 4-6 concise subject keywords`,
                },
              ],
            },
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  extractedText: { type: Type.STRING },
                  tablesCount: { type: Type.INTEGER },
                  keyTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['summary', 'extractedText', 'tablesCount', 'keyTopics'],
              },
            },
          })
        );

        const parsed = safeParseJson<{
          summary?: string;
          extractedText?: string;
          tablesCount?: number;
          keyTopics?: string[];
        }>(response.text, {});
        summary = parsed.summary || 'PDF document processed via Gemini multimodal engine.';
        rawText = parsed.extractedText || '';
        tablesCount = Number(parsed.tablesCount) || 0;
        keyTopics = Array.isArray(parsed.keyTopics) ? parsed.keyTopics.slice(0, 6) : [];
      } else {
        if (ext === 'docx') {
          if (!base64Data || typeof base64Data !== 'string') {
            return res.status(400).json({ error: 'DOCX upload requires base64Data payload.' });
          }
          const buffer = Buffer.from(base64Data, 'base64');
          sizeBytes = buffer.byteLength;
          if (sizeBytes > 20 * 1024 * 1024) {
            return res.status(413).json({ error: 'DOCX exceeds 20 MB tactical ingest limit.' });
          }
          const result = await mammoth.extractRawText({ buffer });
          rawText = result.value.trim();
        } else {
          rawText =
            typeof textContent === 'string'
              ? textContent
              : base64Data
                ? Buffer.from(base64Data, 'base64').toString('utf-8')
                : '';
          sizeBytes = Buffer.byteLength(rawText, 'utf-8');
          if (sizeBytes > 20 * 1024 * 1024) {
            return res.status(413).json({ error: 'Text document exceeds 20 MB tactical ingest limit.' });
          }
        }

        if (!rawText.trim()) {
          return res.status(400).json({ error: 'Document appears empty or unreadable.' });
        }

        const analysisSnippet = rawText.slice(0, 28000);
        const response = await withRetry(() =>
          ai.models.generateContent({
            model: selectedModel,
            contents: `Analyze the following uploaded document (${safeFilename}) and return JSON with:\n- summary: concise 3-4 sentence executive abstract\n- tablesCount: estimated number of data tables present\n- keyTopics: array of 4-6 concise subject keywords\n\nDOCUMENT CONTENT:\n${analysisSnippet}`,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  tablesCount: { type: Type.INTEGER },
                  keyTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['summary', 'tablesCount', 'keyTopics'],
              },
            },
          })
        );

        const parsed = safeParseJson<{
          summary?: string;
          tablesCount?: number;
          keyTopics?: string[];
        }>(response.text, {});
        summary = parsed.summary || 'Document indexed for MAGI deliberation context.';
        tablesCount = Number(parsed.tablesCount) || 0;
        keyTopics = Array.isArray(parsed.keyTopics) ? parsed.keyTopics.slice(0, 6) : [];
      }

      const wordCount = rawText.split(/\s+/).filter(Boolean).length;

      const doc: IngestedDocument = {
        id: `doc_${crypto.randomBytes(6).toString('hex')}`,
        filename: safeFilename,
        extension: ext as IngestedDocument['extension'],
        sizeBytes,
        uploadedAt: new Date().toISOString(),
        active: true,
        summary,
        extractedText: rawText.slice(0, 60000),
        tablesCount,
        keyTopics,
        wordCount,
        modelUsed: selectedModel,
      };

      res.json({ document: doc });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // MODULE B1: Direct Real-Time CrossRef + Semantic Scholar Search
  app.post('/api/academic/search', async (req, res) => {
    try {
      const { query, limit } = req.body as { query?: string; limit?: number };
      if (!query || typeof query !== 'string' || query.trim().length < 2) {
        return res.status(400).json({ error: 'Search query must be at least 2 characters.' });
      }
      const papers = await searchAcademicEvidence(
        [query.trim()],
        Math.min(Math.max(Number(limit) || 8, 2), 12)
      );
      res.json({ papers });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Academic search failed.';
      res.status(500).json({ error: msg });
    }
  });

  // MODULE B2: Citation & APA 7 Tactical Auditor
  app.post('/api/academic/audit', async (req, res) => {
    try {
      const { text, sourceLabel, uploadedDocTitles, model } = req.body as {
        text?: string;
        sourceLabel?: string;
        uploadedDocTitles?: string[];
        model?: string;
      };

      if (!text || typeof text !== 'string' || text.trim().length < 15) {
        return res
          .status(400)
          .json({ error: 'Provide text or select a document containing citations to audit.' });
      }

      const selectedModel = resolveAllowedModel(model);
      const ai = getGeminiClient();

      const extractRes = await withRetry(() =>
        ai.models.generateContent({
          model: selectedModel,
          contents: `Extract every bibliographic reference, in-text academic citation, DOI, or named study from the following text. For each citation, also inspect its APA 7 formatting compliance.\nReturn JSON with:\n- citations: array (max 15) of objects { rawCitation, extractedTitle, extractedAuthor, extractedYear, extractedDoi, apa7Issues: string[], suggestedApa7 }\n- overallAssessment: brief 2-sentence audit note\n\nTEXT TO AUDIT:\n${text.slice(0, 30000)}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                citations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      rawCitation: { type: Type.STRING },
                      extractedTitle: { type: Type.STRING },
                      extractedAuthor: { type: Type.STRING },
                      extractedYear: { type: Type.STRING },
                      extractedDoi: { type: Type.STRING },
                      apa7Issues: { type: Type.ARRAY, items: { type: Type.STRING } },
                      suggestedApa7: { type: Type.STRING },
                    },
                    required: ['rawCitation', 'extractedTitle', 'apa7Issues', 'suggestedApa7'],
                  },
                },
                overallAssessment: { type: Type.STRING },
              },
              required: ['citations', 'overallAssessment'],
            },
          },
        })
      );

      const extracted = safeParseJson<{
        citations?: Array<{
          rawCitation: string;
          extractedTitle?: string;
          extractedAuthor?: string;
          extractedYear?: string;
          extractedDoi?: string;
          apa7Issues?: string[];
          suggestedApa7?: string;
        }>;
        overallAssessment?: string;
      }>(extractRes.text, {});

      const rawList = (extracted.citations ?? []).slice(0, 12);
      const docTitles = Array.isArray(uploadedDocTitles) ? uploadedDocTitles : [];

      const audited: AuditedCitation[] = await mapWithConcurrency(
        rawList,
        2,
        250,
        async (item, idx): Promise<AuditedCitation> => {
          const searchTerm = (
            item.extractedDoi ||
            item.extractedTitle ||
            `${item.extractedAuthor ?? ''} ${item.extractedYear ?? ''} ${item.rawCitation.slice(0, 90)}`
          ).trim();

          const [cr, ss] = await Promise.all([
            searchCrossRef(searchTerm, 3),
            searchSemanticScholar(searchTerm, 3),
          ]);
          const candidates = [...cr, ...ss];

          const cleanDoi = (item.extractedDoi || '')
            .replace(/^https?:\/\/doi\.org\//i, '')
            .trim()
            .toLowerCase();

          let bestPaper: VerifiedPaper | null = null;
          let bestScore = 0;

          for (const cand of candidates) {
            if (cleanDoi && cand.doi && cand.doi.toLowerCase() === cleanDoi) {
              bestPaper = cand;
              bestScore = 1;
              break;
            }
            const titleTarget = item.extractedTitle || item.rawCitation;
            const overlap = computeTokenOverlap(titleTarget, cand.title);
            const authorMatch =
              item.extractedAuthor &&
              cand.authors.some((a) =>
                a.toLowerCase().includes(item.extractedAuthor!.toLowerCase().split(/[,\s]+/)[0] || '___')
              )
                ? 0.2
                : 0;
            const yearMatch =
              item.extractedYear && cand.year && String(cand.year) === item.extractedYear.trim()
                ? 0.15
                : 0;
            const score = Math.min(1, overlap + authorMatch + yearMatch);
            if (score > bestScore) {
              bestScore = score;
              bestPaper = cand;
            }
          }

          const matchesUploadedDoc = docTitles.some(
            (dt) => computeTokenOverlap(item.rawCitation, dt) >= 0.45
          );

          let status: CitationTrafficLight = 'UNVERIFIED';
          let verdictNote =
            'No matching record located in CrossRef or Semantic Scholar. High hallucination or unindexed source risk.';
          let sourceDatabase: AuditedCitation['sourceDatabase'] = 'None';
          let apa7Formatted = item.suggestedApa7 || item.rawCitation;
          const issues = Array.isArray(item.apa7Issues) ? [...item.apa7Issues] : [];

          if (bestPaper && bestScore >= 0.65) {
            sourceDatabase = bestPaper.source;
            apa7Formatted = buildApa7Citation(bestPaper);
            if (issues.length === 0) {
              status = 'VERIFIED';
              verdictNote = `Verified against ${bestPaper.source}${bestPaper.doi ? ` (DOI: ${bestPaper.doi})` : ''}. APA 7 compliant.`;
            } else {
              status = 'PARTIAL';
              verdictNote = `Source exists in ${bestPaper.source}, but citation requires APA 7 formatting correction.`;
            }
          } else if (bestPaper && bestScore >= 0.42) {
            status = 'PARTIAL';
            sourceDatabase = bestPaper.source;
            apa7Formatted = buildApa7Citation(bestPaper);
            verdictNote = `Partial metadata match in ${bestPaper.source}. Confirm author, year, and DOI manually.`;
          } else if (matchesUploadedDoc) {
            status = 'VERIFIED';
            sourceDatabase = 'Uploaded Context';
            verdictNote = 'Grounded in active uploaded internal document context.';
          }

          return {
            id: `cit_${idx + 1}_${crypto.randomBytes(3).toString('hex')}`,
            rawCitation: item.rawCitation,
            status,
            confidence: Math.round(
              status === 'VERIFIED'
                ? Math.max(85, bestScore * 100)
                : status === 'PARTIAL'
                  ? Math.max(55, bestScore * 100)
                  : Math.min(35, bestScore * 100)
            ),
            apa7Formatted,
            apa7Issues: issues,
            matchedTitle: bestPaper?.title,
            matchedAuthors: bestPaper?.authors,
            matchedYear: bestPaper?.year,
            matchedDoi: bestPaper?.doi,
            matchedUrl: bestPaper?.url,
            sourceDatabase,
            verdictNote,
          };
        }
      );

      const report: CitationAuditReport = {
        id: `audit_${Date.now()}`,
        sourceLabel: typeof sourceLabel === 'string' && sourceLabel.trim() ? sourceLabel.trim() : 'MANUAL_INPUT',
        auditedAt: new Date().toISOString(),
        totalFound: audited.length,
        verifiedCount: audited.filter((c) => c.status === 'VERIFIED').length,
        partialCount: audited.filter((c) => c.status === 'PARTIAL').length,
        unverifiedCount: audited.filter((c) => c.status === 'UNVERIFIED').length,
        citations: audited,
        overallAssessment:
          audited.length === 0
            ? 'No explicit bibliographic references or in-text citations were detected in the supplied text.'
            : extracted.overallAssessment || 'Citation verification audit complete.',
      };

      res.json({ report });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // MAGI TRI-NODE DELIBERATION (SSE Streaming Phase 0 -> Phase 1 -> Phase 2)
  app.post('/api/magi/deliberate', async (req, res) => {
    const { dilemma, model, academicGroundingEnabled, activeDocs } = req.body as {
      dilemma?: string;
      model?: string;
      academicGroundingEnabled?: boolean;
      activeDocs?: ActiveDocContext[];
    };

    if (!dilemma || typeof dilemma !== 'string' || dilemma.trim().length < 5) {
      return res
        .status(400)
        .json({ error: 'Enter a tactical dilemma or evaluation prompt (min 5 characters).' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableFinished) {
        clientClosed = true;
      }
    });

    const heartbeat = setInterval(() => {
      if (!clientClosed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 8000);

    const sendEvent = (event: { type: string; payload: unknown }) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    };

    try {
      const sanitizedDocs: ActiveDocContext[] = Array.isArray(activeDocs)
        ? activeDocs.slice(0, 8).map((d) => ({
            id: String(d.id || ''),
            filename: String(d.filename || 'document'),
            summary: String(d.summary || '').slice(0, 2000),
            extractedText: String(d.extractedText || '').slice(0, 12000),
          }))
        : [];

      await runMagiDeliberationStream(
        {
          dilemma: dilemma.trim().slice(0, 4000),
          model: resolveAllowedModel(model),
          academicGroundingEnabled: Boolean(academicGroundingEnabled),
          activeDocs: sanitizedDocs,
        },
        sendEvent
      );
    } catch (err) {
      const formatted = formatGeminiError(err);
      sendEvent({ type: 'ERROR', payload: { message: formatted.message } });
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // MODULE C: Structured Document Synthesis grounded in MAGI consensus + docs + verified evidence
  app.post('/api/documents/generate', async (req, res) => {
    try {
      const {
        template,
        customInstructions,
        dilemma,
        consensusLabel,
        nodeSummaries,
        activeDocs,
        verifiedEvidence,
        model,
      } = req.body as {
        template?: SynthesisTemplate;
        customInstructions?: string;
        dilemma?: string;
        consensusLabel?: string;
        nodeSummaries?: string;
        activeDocs?: ActiveDocContext[];
        verifiedEvidence?: VerifiedPaper[];
        model?: string;
      };

      const safeTemplate: SynthesisTemplate =
        template && ALLOWED_TEMPLATES.has(template) ? template : 'TACTICAL_BRIEFING';
      const selectedModel = resolveAllowedModel(model);
      const ai = getGeminiClient();

      const papers = Array.isArray(verifiedEvidence) ? verifiedEvidence.slice(0, 12) : [];
      const docs = Array.isArray(activeDocs) ? activeDocs.slice(0, 6) : [];

      const evidenceBlock = formatVerifiedEvidenceBlock(papers);
      const docsBlock =
        docs.length > 0
          ? `[UPLOADED_DOCUMENTS]\n${docs
              .map(
                (d, idx) =>
                  `[DOC-${idx + 1}: ${d.filename}]\nSummary: ${d.summary}\nExcerpt: ${d.extractedText.slice(0, 5000)}`
              )
              .join('\n\n')}\n[/UPLOADED_DOCUMENTS]`
          : '';

      const templateInstructions: Record<SynthesisTemplate, string> = {
        TACTICAL_BRIEFING:
          'Format as an authoritative NERV / MAGI Tactical Evaluation Briefing with numbered operational sections: Directive Scope, Tri-Node Deliberation Matrix Analysis, Risk & Mitigation Architecture, and Final Binding Recommendation.',
        ACADEMIC_SYNTHESIS_APA7:
          'Format as a rigorous APA 7 Academic Literature Synthesis with Abstract/Executive Summary, Theoretical & Empirical Background, Critical Synthesis of Perspectives, Methodological Limitations, and Conclusion. Include inline APA 7 author-year citations strictly drawn from [VERIFIED_EVIDENCE] and [UPLOADED_DOCUMENTS].',
        EXECUTIVE_MEMORANDUM:
          'Format as a concise Executive Decision Memorandum with Strategic Context, Evidence Assessment, Trade-off Comparison, Implementation Roadmap, and Governance Controls.',
        RESEARCH_PROPOSAL:
          'Format as a structured Research Proposal with Problem Statement, Grounded Literature Review, Research Questions/Hypotheses, Proposed Methodology, and Expected Impact.',
      };

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: selectedModel,
          contents: `Generate a publication-ready structured document.\n\nTEMPLATE STYLE: ${safeTemplate}\n${templateInstructions[safeTemplate]}\n\nPRIMARY DILEMMA / TOPIC:\n${dilemma || customInstructions || 'MAGI Tactical Evaluation'}\n\nMAGI CONSENSUS STATUS: ${consensusLabel || 'ACTIVE EVALUATION'}\n\nMAGI DELIBERATION OUTPUT:\n${nodeSummaries || 'No prior MAGI run attached; synthesize directly from active documents and verified evidence.'}\n\nADDITIONAL OPERATOR INSTRUCTIONS:\n${customInstructions || 'None'}\n\n${docsBlock}\n\n${evidenceBlock}\n\nCRITICAL GROUNDING RULE: Never invent or hallucinate external citations, DOIs, or references. Every entry in referencesApa7 MUST come verbatim from [VERIFIED_EVIDENCE] or reference an uploaded document in [UPLOADED_DOCUMENTS]. Respond in the same language as the PRIMARY DILEMMA / ADDITIONAL OPERATOR INSTRUCTIONS.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                subtitle: { type: Type.STRING },
                executiveSummary: { type: Type.STRING },
                sections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      heading: { type: Type.STRING },
                      body: { type: Type.STRING },
                    },
                    required: ['heading', 'body'],
                  },
                },
                referencesApa7: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['title', 'subtitle', 'executiveSummary', 'sections', 'referencesApa7'],
            },
          },
        })
      );

      const parsed = safeParseJson<{
        title?: string;
        subtitle?: string;
        executiveSummary?: string;
        sections?: Array<{ heading: string; body: string }>;
        referencesApa7?: string[];
      }>(response.text, {});

      // Strictly keep verified APA 7 references from CrossRef/Semantic Scholar plus uploaded docs
      const canonicalRefs = papers.map((p) => p.apa7);
      const finalRefs =
        canonicalRefs.length > 0
          ? canonicalRefs
          : Array.isArray(parsed.referencesApa7)
            ? parsed.referencesApa7
            : [];

      const generatedDoc: GeneratedDocument = {
        id: `syn_${Date.now()}`,
        title: parsed.title || 'MAGI TACTICAL EVALUATION DOSSIER',
        subtitle: parsed.subtitle || `${safeTemplate.replace(/_/g, ' ')} // CODE 127`,
        template: safeTemplate,
        generatedAt: new Date().toISOString(),
        executiveSummary: parsed.executiveSummary || '',
        sections: Array.isArray(parsed.sections) ? parsed.sections : [],
        referencesApa7: finalRefs,
        groundedSourceCount: papers.length + docs.length,
        consensusTag: consensusLabel || 'STANDBY',
      };

      res.json({ document: generatedDoc });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // JSON error handler for oversized payloads (413) and malformed JSON (400)
  app.use(
    (
      err: { status?: number; type?: string; message?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        return res.status(413).json({ error: 'Request payload exceeds 28 MB server limit (max 20 MB file).' });
      }
      if (err?.type === 'entity.parse.failed' || err?.status === 400) {
        return res.status(400).json({ error: 'Malformed JSON request body.' });
      }
      return next(err);
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[MAGI_SYSTEM] Tactical Console listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
