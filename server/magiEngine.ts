import { ThinkingLevel, Type } from '@google/genai';
import { formatGeminiError, getGeminiClient, safeParseJson, withRetry } from './gemini.ts';
import { formatVerifiedEvidenceBlock, searchAcademicEvidence } from './academic.ts';
import type {
  AllowedModel,
  ConsensusStatus,
  MagiNodeId,
  NodeDeliberationResult,
  NodeVote,
  VerifiedPaper,
} from '../src/types/magi.ts';

export interface ActiveDocContext {
  id: string;
  filename: string;
  summary: string;
  extractedText: string;
}

interface NodeProfile {
  nodeId: MagiNodeId;
  codeName: string;
  archetype: string;
  engineLabel: string;
  systemDirective: string;
}

const NODE_PROFILES: Record<MagiNodeId, NodeProfile> = {
  BALTHASAR: {
    nodeId: 'BALTHASAR',
    codeName: 'BALTHASAR・2',
    archetype: 'MOTHER // OPERATIONAL & PROTECTIVE PRAGMATIST',
    engineLabel: 'GEMINI CORE',
    systemDirective:
      'You are BALTHASAR-2, the Mother aspect of the NERV MAGI supercomputer system. Evaluate dilemmas through protective pragmatism, operational resilience, mission continuity, risk containment, and structural safeguards. Vote AFFIRMATIVE if the action is operationally viable with manageable safeguards, or NEGATIVE if unacceptable systemic failure or harm is likely.',
  },
  CASPER: {
    nodeId: 'CASPER',
    codeName: 'CASPER・3',
    archetype: 'WOMAN // ETHICAL, HUMAN & STRATEGIC INSTINCT',
    engineLabel: 'KIMI-COMPATIBLE / GEMINI ROUTE',
    systemDirective:
      'You are CASPER-3, the Woman aspect of the NERV MAGI supercomputer system. Evaluate dilemmas through human impact, ethical legitimacy, stakeholder behavior, governance equity, agency, and socio-political consequences. Vote AFFIRMATIVE if the proposal respects human integrity and strategic agency, or NEGATIVE if it introduces unacceptable ethical, human, or institutional damage.',
  },
  MELCHIOR: {
    nodeId: 'MELCHIOR',
    codeName: 'MELCHIOR・1',
    archetype: 'SCIENTIST // EMPIRICAL & METHODOLOGICAL RIGOR',
    engineLabel: 'DEEPSEEK-COMPATIBLE / GEMINI ROUTE',
    systemDirective:
      'You are MELCHIOR-1, the Scientist aspect of the NERV MAGI supercomputer system. Evaluate dilemmas through empirical evidence, methodological validity, falsifiability, quantitative precision, and logical coherence. Vote AFFIRMATIVE only if the technical and evidentiary foundation holds up under scrutiny, or NEGATIVE if evidence is weak, contradictory, or methodologically flawed.',
  },
};

export interface Phase1NodeOutput {
  vote: NodeVote;
  confidence: number;
  summary: string;
  arguments: string[];
  risks: string[];
  citedSources: string[];
}

export interface Phase2NodeOutput {
  finalVote: NodeVote;
  finalConfidence: number;
  rebuttal: string;
  citedSources: string[];
}

function getNodeThinkingConfig(model: AllowedModel) {
  return model === 'gemini-4-hydrogen'
    ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
    : {};
}

function withNodeTimeout<T>(promise: Promise<T>, timeoutMs = 28000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`Upstream AI provider timed out after ${Math.round(timeoutMs / 1000)}s`);
      err.name = 'AbortError';
      reject(err);
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function getNodeTimeoutMs(model: AllowedModel): number {
  return model === 'gemini-4-hydrogen' ? 110000 : 30000;
}

export async function extractAcademicQueries(
  dilemma: string,
  _model: AllowedModel
): Promise<string[]> {
  try {
    const ai = getGeminiClient();
    const response = await withNodeTimeout(
      withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Extract 2 to 3 concise, high-signal English academic literature search queries (3-7 words each) suitable for CrossRef and Semantic Scholar to gather peer-reviewed evidence for the following deliberation dilemma:\n\n"${dilemma}"`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                queries: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['queries'],
            },
          },
        })
      ),
      15000
    );

    const parsed = safeParseJson<{ queries?: string[] }>(response.text, {});
    const list = (parsed.queries ?? [])
      .map((q) => q.trim())
      .filter((q) => q.length >= 3)
      .slice(0, 3);
    return list.length > 0 ? list : [dilemma.slice(0, 100)];
  } catch {
    return [dilemma.slice(0, 100)];
  }
}

function buildContextPayload(docs: ActiveDocContext[], evidence: VerifiedPaper[], academicGrounding: boolean): string {
  const parts: string[] = [];

  if (docs.length > 0) {
    const docBlocks = docs.map((d, idx) => {
      const excerpt = d.extractedText.slice(0, 6500);
      return `[DOC-${idx + 1}: ${d.filename}]\nSummary: ${d.summary}\nContent Excerpt:\n${excerpt}\n[/DOC-${idx + 1}]`;
    });
    parts.push(`[UPLOADED_DOCUMENTS]\n${docBlocks.join('\n\n')}\n[/UPLOADED_DOCUMENTS]`);
  }

  if (academicGrounding) {
    parts.push(formatVerifiedEvidenceBlock(evidence));
    parts.push(
      'STRICT CITATION RULE: You are strictly prohibited from citing any external academic paper, author, year, or DOI that does NOT appear verbatim inside [VERIFIED_EVIDENCE] or [UPLOADED_DOCUMENTS]. If referencing an item, cite its exact [EV-n] / APA 7 string or [DOC-n: filename]. Never fabricate citations.'
    );
  } else if (docs.length > 0) {
    parts.push(
      'GROUNDING RULE: Reference uploaded documents explicitly by [DOC-n: filename] when drawing conclusions from them. Never invent external DOIs or citations.'
    );
  }

  return parts.join('\n\n');
}

const ALLOWED_MOONSHOT_HOSTS = new Set(['api.moonshot.cn', 'api.moonshot.ai']);

function resolveMoonshotChatEndpoint(): string {
  const fallback = 'https://api.moonshot.cn/v1/chat/completions';
  const rawBase = (process.env.MOONSHOT_BASE_URL || 'https://api.moonshot.cn/v1').trim();
  try {
    const parsed = new URL(rawBase);
    if (parsed.protocol !== 'https:' || !ALLOWED_MOONSHOT_HOSTS.has(parsed.hostname.toLowerCase())) {
      return fallback;
    }
    const cleanPath = parsed.pathname
      .replace(/\/+$/, '')
      .replace(/\/chat\/completions$/i, '')
      .replace(/\/v1\/v1$/i, '/v1');
    const finalPath = cleanPath.endsWith('/v1')
      ? `${cleanPath}/chat/completions`
      : `${cleanPath || ''}/v1/chat/completions`;
    return `${parsed.origin}${finalPath}`;
  } catch {
    return fallback;
  }
}

function getMoonshotApiKey(): string | undefined {
  return process.env.MOONSHOT_API_KEY?.trim() || process.env.KIMI_API_KEY?.trim() || undefined;
}

async function runOptionalOpenAiCompatible(
  providerLabel: string,
  endpoint: string,
  apiKey: string,
  modelName: string,
  systemInstruction: string,
  userPrompt: string
): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelName,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      console.warn(
        `[MAGI_ENGINE] ${providerLabel} returned HTTP ${res.status}; falling back to Gemini core.`
      );
      return null;
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? null;
  } catch (err) {
    const reason = err instanceof Error && err.name === 'AbortError' ? 'timeout (18s)' : 'network error';
    console.warn(`[MAGI_ENGINE] ${providerLabel} failed (${reason}); falling back to Gemini core.`);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function executePhase1Node(
  nodeId: MagiNodeId,
  dilemma: string,
  contextPayload: string,
  model: AllowedModel
): Promise<{ output: Phase1NodeOutput; engineUsed: string }> {
  const profile = NODE_PROFILES[nodeId];
  const prompt = `DELIBERATION DIRECTIVE:\n${dilemma}\n\n${contextPayload}\n\nPerform PHASE 1 INDEPENDENT EVALUATION as ${profile.codeName}. Respond in the same language as the DELIBERATION DIRECTIVE (while keeping vote strictly "AFFIRMATIVE" or "NEGATIVE"). Return valid JSON with keys: vote ("AFFIRMATIVE" | "NEGATIVE"), confidence (integer 50-99), summary (concise 2-3 sentence executive stance), arguments (array of 3 crisp points), risks (array of 2-3 key risks/caveats), citedSources (array of exact [EV-n] / [DOC-n] citations used, or empty array if none).`;

  // Optional external routing if user configured server secrets for DeepSeek or Kimi/Moonshot
  if (nodeId === 'MELCHIOR' && process.env.DEEPSEEK_API_KEY?.trim()) {
    const external = await runOptionalOpenAiCompatible(
      'DEEPSEEK',
      'https://api.deepseek.com/chat/completions',
      process.env.DEEPSEEK_API_KEY.trim(),
      'deepseek-chat',
      profile.systemDirective,
      prompt
    );
    if (external) {
      const parsed = safeParseJson<Partial<Phase1NodeOutput>>(external, {});
      if (parsed.vote === 'AFFIRMATIVE' || parsed.vote === 'NEGATIVE') {
        return {
          engineUsed: 'DEEPSEEK API',
          output: {
            vote: parsed.vote,
            confidence: Math.min(99, Math.max(50, Number(parsed.confidence) || 82)),
            summary: parsed.summary || 'Evaluation complete.',
            arguments: Array.isArray(parsed.arguments) ? parsed.arguments.slice(0, 4) : [],
            risks: Array.isArray(parsed.risks) ? parsed.risks.slice(0, 4) : [],
            citedSources: Array.isArray(parsed.citedSources) ? parsed.citedSources.slice(0, 6) : [],
          },
        };
      }
    }
  }

  const moonshotKey = getMoonshotApiKey();
  if (nodeId === 'CASPER' && moonshotKey) {
    const external = await runOptionalOpenAiCompatible(
      'KIMI/MOONSHOT',
      resolveMoonshotChatEndpoint(),
      moonshotKey,
      'moonshot-v1-8k',
      profile.systemDirective,
      prompt
    );
    if (external) {
      const parsed = safeParseJson<Partial<Phase1NodeOutput>>(external, {});
      if (parsed.vote === 'AFFIRMATIVE' || parsed.vote === 'NEGATIVE') {
        return {
          engineUsed: 'KIMI API',
          output: {
            vote: parsed.vote,
            confidence: Math.min(99, Math.max(50, Number(parsed.confidence) || 82)),
            summary: parsed.summary || 'Evaluation complete.',
            arguments: Array.isArray(parsed.arguments) ? parsed.arguments.slice(0, 4) : [],
            risks: Array.isArray(parsed.risks) ? parsed.risks.slice(0, 4) : [],
            citedSources: Array.isArray(parsed.citedSources) ? parsed.citedSources.slice(0, 6) : [],
          },
        };
      }
    }
  }

  const ai = getGeminiClient();
  const response = await withNodeTimeout(
    withRetry(() =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          ...getNodeThinkingConfig(model),
          systemInstruction: profile.systemDirective,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              vote: { type: Type.STRING, enum: ['AFFIRMATIVE', 'NEGATIVE'] },
              confidence: { type: Type.INTEGER },
              summary: { type: Type.STRING },
              arguments: { type: Type.ARRAY, items: { type: Type.STRING } },
              risks: { type: Type.ARRAY, items: { type: Type.STRING } },
              citedSources: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['vote', 'confidence', 'summary', 'arguments', 'risks', 'citedSources'],
          },
        },
      })
    ),
    getNodeTimeoutMs(model)
  );

  const parsed = safeParseJson<Partial<Phase1NodeOutput>>(response.text, {});
  const vote: NodeVote = parsed.vote === 'NEGATIVE' ? 'NEGATIVE' : 'AFFIRMATIVE';
  return {
    engineUsed: `${model.toUpperCase()} (${profile.nodeId === 'BALTHASAR' ? 'NATIVE' : 'UNIFIED CORE'})`,
    output: {
      vote,
      confidence: Math.min(99, Math.max(50, Number(parsed.confidence) || 80)),
      summary: parsed.summary || 'Phase 1 analysis complete.',
      arguments: Array.isArray(parsed.arguments) ? parsed.arguments.slice(0, 4) : [],
      risks: Array.isArray(parsed.risks) ? parsed.risks.slice(0, 4) : [],
      citedSources: Array.isArray(parsed.citedSources) ? parsed.citedSources.slice(0, 6) : [],
    },
  };
}

async function executePhase2Node(
  nodeId: MagiNodeId,
  dilemma: string,
  contextPayload: string,
  phase1Map: Record<MagiNodeId, Phase1NodeOutput>,
  model: AllowedModel
): Promise<Phase2NodeOutput> {
  const profile = NODE_PROFILES[nodeId];
  const peers = (['BALTHASAR', 'CASPER', 'MELCHIOR'] as MagiNodeId[])
    .filter((id) => id !== nodeId)
    .map(
      (id) =>
        `${NODE_PROFILES[id].codeName} voted ${phase1Map[id].vote} (${phase1Map[id].confidence}%): ${phase1Map[id].summary}\n  Key arguments: ${phase1Map[id].arguments.join(' | ')}`
    )
    .join('\n\n');

  const own = phase1Map[nodeId];
  const prompt = `DELIBERATION DIRECTIVE:\n${dilemma}\n\n${contextPayload}\n\nYOUR PHASE 1 STANCE (${profile.codeName}):\nVote: ${own.vote} (${own.confidence}%)\nSummary: ${own.summary}\n\nPEER MAGI NODES PHASE 1 POSITIONS:\n${peers}\n\nPerform PHASE 2 CROSS-EXAMINATION & FINAL BINDING VOTE. Directly engage with peer arguments or dissent, maintain your distinct cognitive persona (${profile.archetype}), decide whether to uphold or revise your vote, and keep citations strictly within [VERIFIED_EVIDENCE] or [UPLOADED_DOCUMENTS]. Respond in the same language as the DELIBERATION DIRECTIVE. Return valid JSON with keys: finalVote ("AFFIRMATIVE" | "NEGATIVE"), finalConfidence (integer 50-99), rebuttal (concise rebuttal and final rationale), citedSources (array of strings).`;

  if (nodeId === 'MELCHIOR' && process.env.DEEPSEEK_API_KEY?.trim()) {
    const external = await runOptionalOpenAiCompatible(
      'DEEPSEEK',
      'https://api.deepseek.com/chat/completions',
      process.env.DEEPSEEK_API_KEY.trim(),
      'deepseek-chat',
      profile.systemDirective,
      prompt
    );
    if (external) {
      const parsed = safeParseJson<Partial<Phase2NodeOutput>>(external, {});
      if (parsed.finalVote === 'AFFIRMATIVE' || parsed.finalVote === 'NEGATIVE') {
        return {
          finalVote: parsed.finalVote,
          finalConfidence: Math.min(99, Math.max(50, Number(parsed.finalConfidence) || own.confidence)),
          rebuttal: parsed.rebuttal || own.summary,
          citedSources: Array.from(
            new Set([...(own.citedSources ?? []), ...(Array.isArray(parsed.citedSources) ? parsed.citedSources : [])])
          ).slice(0, 8),
        };
      }
    }
  }

  const moonshotKey = getMoonshotApiKey();
  if (nodeId === 'CASPER' && moonshotKey) {
    const external = await runOptionalOpenAiCompatible(
      'KIMI/MOONSHOT',
      resolveMoonshotChatEndpoint(),
      moonshotKey,
      'moonshot-v1-8k',
      profile.systemDirective,
      prompt
    );
    if (external) {
      const parsed = safeParseJson<Partial<Phase2NodeOutput>>(external, {});
      if (parsed.finalVote === 'AFFIRMATIVE' || parsed.finalVote === 'NEGATIVE') {
        return {
          finalVote: parsed.finalVote,
          finalConfidence: Math.min(99, Math.max(50, Number(parsed.finalConfidence) || own.confidence)),
          rebuttal: parsed.rebuttal || own.summary,
          citedSources: Array.from(
            new Set([...(own.citedSources ?? []), ...(Array.isArray(parsed.citedSources) ? parsed.citedSources : [])])
          ).slice(0, 8),
        };
      }
    }
  }

  const ai = getGeminiClient();
  const response = await withNodeTimeout(
    withRetry(() =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          ...getNodeThinkingConfig(model),
          systemInstruction: profile.systemDirective,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              finalVote: { type: Type.STRING, enum: ['AFFIRMATIVE', 'NEGATIVE'] },
              finalConfidence: { type: Type.INTEGER },
              rebuttal: { type: Type.STRING },
              citedSources: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['finalVote', 'finalConfidence', 'rebuttal', 'citedSources'],
          },
        },
      })
    ),
    getNodeTimeoutMs(model)
  );

  const parsed = safeParseJson<Partial<Phase2NodeOutput>>(response.text, {});
  const finalVote: NodeVote = parsed.finalVote === 'NEGATIVE' ? 'NEGATIVE' : 'AFFIRMATIVE';
  const mergedCitations = Array.from(
    new Set([...(own.citedSources ?? []), ...(Array.isArray(parsed.citedSources) ? parsed.citedSources : [])])
  ).slice(0, 8);

  return {
    finalVote,
    finalConfidence: Math.min(99, Math.max(50, Number(parsed.finalConfidence) || own.confidence)),
    rebuttal: parsed.rebuttal || own.summary,
    citedSources: mergedCitations,
  };
}

export function evaluateConsensus(votes: NodeVote[]): {
  consensus: ConsensusStatus;
  consensusLabel: string;
  affirmativeCount: number;
  negativeCount: number;
} {
  const affirmativeCount = votes.filter((v) => v === 'AFFIRMATIVE').length;
  const negativeCount = votes.filter((v) => v === 'NEGATIVE').length;

  if (affirmativeCount === 3) {
    return {
      consensus: 'ALL_GREEN',
      consensusLabel: 'ALL GREEN / COMPLETE',
      affirmativeCount,
      negativeCount,
    };
  }
  if (affirmativeCount === 2 && negativeCount === 1) {
    return {
      consensus: 'RESTRICTED_PASS',
      consensusLabel: 'RESTRICTED PASS / SPLIT DECISION',
      affirmativeCount,
      negativeCount,
    };
  }
  return {
    consensus: 'LOCKOUT',
    consensusLabel: 'TACTICAL ALERT / LOCKOUT',
    affirmativeCount,
    negativeCount,
  };
}

export interface StreamEvent {
  type:
    | 'PHASE_0_START'
    | 'PHASE_0_COMPLETE'
    | 'PHASE_1_START'
    | 'PHASE_1_NODE_DONE'
    | 'PHASE_2_START'
    | 'PHASE_2_NODE_DONE'
    | 'COMPLETE'
    | 'ERROR';
  payload: unknown;
}

export async function runMagiDeliberationStream(
  params: {
    dilemma: string;
    model: AllowedModel;
    academicGroundingEnabled: boolean;
    activeDocs: ActiveDocContext[];
  },
  emit: (event: StreamEvent) => void
): Promise<void> {
  const { dilemma, model, academicGroundingEnabled, activeDocs } = params;

  let extractedQueries: string[] = [];
  let verifiedEvidence: VerifiedPaper[] = [];

  if (academicGroundingEnabled) {
    emit({ type: 'PHASE_0_START', payload: { message: 'EXTRACTING SCIENTIFIC CONCEPTS & QUERYING CROSSREF / SEMANTIC SCHOLAR...' } });
    extractedQueries = await extractAcademicQueries(dilemma, model);
    verifiedEvidence = await searchAcademicEvidence(extractedQueries, 8);
    emit({
      type: 'PHASE_0_COMPLETE',
      payload: { extractedQueries, verifiedEvidence },
    });
  }

  const contextPayload = buildContextPayload(activeDocs, verifiedEvidence, academicGroundingEnabled);

  emit({ type: 'PHASE_1_START', payload: { message: 'PHASE 1 // INDEPENDENT TRI-NODE EVALUATION' } });

  const nodeOrder: MagiNodeId[] = ['BALTHASAR', 'CASPER', 'MELCHIOR'];
  const phase1Outputs = {} as Record<MagiNodeId, Phase1NodeOutput>;
  const enginesUsed = {} as Record<MagiNodeId, string>;
  let phase1Failures = 0;
  let firstPhase1Error: unknown = null;

  await Promise.all(
    nodeOrder.map(async (nodeId) => {
      try {
        const res = await executePhase1Node(nodeId, dilemma, contextPayload, model);
        phase1Outputs[nodeId] = res.output;
        enginesUsed[nodeId] = res.engineUsed;
      } catch (err) {
        phase1Failures += 1;
        if (!firstPhase1Error) firstPhase1Error = err;
        const formatted = formatGeminiError(err);
        phase1Outputs[nodeId] = {
          vote: 'NEGATIVE',
          confidence: 50,
          summary: `NODE FAULT (${formatted.status}): ${formatted.message}`,
          arguments: [],
          risks: ['Upstream AI node did not return a valid Phase 1 response.'],
          citedSources: [],
        };
        enginesUsed[nodeId] = 'DEGRADED / FAULT';
      }
      emit({
        type: 'PHASE_1_NODE_DONE',
        payload: {
          nodeId,
          vote: phase1Outputs[nodeId].vote,
          confidence: phase1Outputs[nodeId].confidence,
          summary: phase1Outputs[nodeId].summary,
          engineLabel: enginesUsed[nodeId],
        },
      });
    })
  );

  if (phase1Failures === nodeOrder.length && firstPhase1Error) {
    throw firstPhase1Error;
  }

  emit({ type: 'PHASE_2_START', payload: { message: 'PHASE 2 // CROSS-NODE REBUTTAL & FINAL VOTE' } });

  const finalNodes = {} as Record<MagiNodeId, NodeDeliberationResult>;

  await Promise.all(
    nodeOrder.map(async (nodeId) => {
      const profile = NODE_PROFILES[nodeId];
      const p1 = phase1Outputs[nodeId];
      let p2: Phase2NodeOutput;
      try {
        p2 = await executePhase2Node(nodeId, dilemma, contextPayload, phase1Outputs, model);
      } catch (err) {
        const formatted = formatGeminiError(err);
        p2 = {
          finalVote: p1.vote,
          finalConfidence: p1.confidence,
          rebuttal: `PHASE 2 FALLBACK (${formatted.status}): Retained Phase 1 vote due to upstream error — ${formatted.message}`,
          citedSources: p1.citedSources,
        };
      }
      const result: NodeDeliberationResult = {
        nodeId,
        codeName: profile.codeName,
        archetype: profile.archetype,
        engineLabel: enginesUsed[nodeId],
        phase1Vote: p1.vote,
        phase1Confidence: p1.confidence,
        phase1Summary: p1.summary,
        phase1Arguments: p1.arguments,
        phase1Risks: p1.risks,
        finalVote: p2.finalVote,
        finalConfidence: p2.finalConfidence,
        phase2Rebuttal: p2.rebuttal,
        citedSources: p2.citedSources,
        changedVote: p1.vote !== p2.finalVote,
      };
      finalNodes[nodeId] = result;
      emit({
        type: 'PHASE_2_NODE_DONE',
        payload: { nodeId, result },
      });
    })
  );

  const evaluation = evaluateConsensus([
    finalNodes.BALTHASAR.finalVote,
    finalNodes.CASPER.finalVote,
    finalNodes.MELCHIOR.finalVote,
  ]);

  emit({
    type: 'COMPLETE',
    payload: {
      id: `magi_${Date.now()}`,
      timestamp: new Date().toISOString(),
      dilemma,
      model,
      academicGroundingEnabled,
      activeDocIds: activeDocs.map((d) => d.id),
      activeDocNames: activeDocs.map((d) => d.filename),
      extractedQueries,
      verifiedEvidence,
      nodes: finalNodes,
      ...evaluation,
    },
  });
}
