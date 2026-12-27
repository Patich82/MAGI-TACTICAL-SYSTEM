export type MagiNodeId = 'BALTHASAR' | 'CASPER' | 'MELCHIOR';

export type NodeVisualState =
  | 'STANDBY'
  | 'DELIBERATING'
  | 'AFFIRMATIVE'
  | 'NEGATIVE'
  | 'HOLD'
  | 'LOCKOUT';

export type OverrideNodeState = 'AUTO' | 'AFFIRMATIVE' | 'NEGATIVE' | 'HOLD';

export type NodeVote = 'AFFIRMATIVE' | 'NEGATIVE';

export type ConsensusStatus =
  | 'STANDBY'
  | 'DELIBERATING'
  | 'ALL_GREEN'
  | 'RESTRICTED_PASS'
  | 'HOLD'
  | 'LOCKOUT';

export type AllowedModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export type ActiveTab = 'MAGI_CORE' | 'DATA_INGEST' | 'ACADEMIC_GROUNDING' | 'DOC_SYNTHESIS';

export interface IngestedDocument {
  id: string;
  filename: string;
  extension: 'pdf' | 'docx' | 'txt' | 'md';
  sizeBytes: number;
  uploadedAt: string;
  active: boolean;
  summary: string;
  extractedText: string;
  tablesCount: number;
  keyTopics: string[];
  wordCount: number;
  modelUsed: string;
}

export interface VerifiedPaper {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string | null;
  url: string | null;
  source: 'CrossRef' | 'Semantic Scholar';
  citationCount?: number;
  abstractSnippet?: string;
  apa7: string;
}

export interface NodeDeliberationResult {
  nodeId: MagiNodeId;
  codeName: string;
  archetype: string;
  engineLabel: string;
  phase1Vote: NodeVote;
  phase1Confidence: number;
  phase1Summary: string;
  phase1Arguments: string[];
  phase1Risks: string[];
  finalVote: NodeVote;
  finalConfidence: number;
  phase2Rebuttal: string;
  citedSources: string[];
  changedVote: boolean;
}

export interface DeliberationRecord {
  id: string;
  timestamp: string;
  dilemma: string;
  model: AllowedModel;
  academicGroundingEnabled: boolean;
  activeDocIds: string[];
  activeDocNames: string[];
  extractedQueries: string[];
  verifiedEvidence: VerifiedPaper[];
  nodes: Record<MagiNodeId, NodeDeliberationResult>;
  consensus: ConsensusStatus;
  consensusLabel: string;
  affirmativeCount: number;
  negativeCount: number;
}

export type CitationTrafficLight = 'VERIFIED' | 'PARTIAL' | 'UNVERIFIED';

export interface AuditedCitation {
  id: string;
  rawCitation: string;
  status: CitationTrafficLight;
  confidence: number;
  apa7Formatted: string;
  apa7Issues: string[];
  matchedTitle?: string;
  matchedAuthors?: string[];
  matchedYear?: number | null;
  matchedDoi?: string | null;
  matchedUrl?: string | null;
  sourceDatabase?: 'CrossRef' | 'Semantic Scholar' | 'Uploaded Context' | 'None';
  verdictNote: string;
}

export interface CitationAuditReport {
  id: string;
  sourceLabel: string;
  auditedAt: string;
  totalFound: number;
  verifiedCount: number;
  partialCount: number;
  unverifiedCount: number;
  citations: AuditedCitation[];
  overallAssessment: string;
}

export type SynthesisTemplate =
  | 'TACTICAL_BRIEFING'
  | 'ACADEMIC_SYNTHESIS_APA7'
  | 'EXECUTIVE_MEMORANDUM'
  | 'RESEARCH_PROPOSAL';

export interface GeneratedDocumentSection {
  heading: string;
  body: string;
}

export interface GeneratedDocument {
  id: string;
  title: string;
  subtitle: string;
  template: SynthesisTemplate;
  generatedAt: string;
  executiveSummary: string;
  sections: GeneratedDocumentSection[];
  referencesApa7: string[];
  groundedSourceCount: number;
  consensusTag: string;
}
