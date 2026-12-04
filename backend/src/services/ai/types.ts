import type { DetectedChange } from '../comparison/documentDiff';

export const DEPARTMENTS = ['MARKETING', 'SALES', 'OPERATIONS', 'UNKNOWN'] as const;
export const CONFIDENCE_LEVELS = ['HIGH', 'MEDIUM', 'LOW'] as const;

export type DepartmentValue = (typeof DEPARTMENTS)[number];
export type ConfidenceValue = (typeof CONFIDENCE_LEVELS)[number];

// What the AI adds to a factual change. Note what is NOT here: old value, new
// value and evidence. The AI never gets to restate facts, so it cannot alter them.
export interface ChangeAnalysis {
  fieldKey: string;
  affectedDepartment: DepartmentValue;
  businessImpact: string;
  suggestedAction: string;
  impactInferred: boolean;
  confidence: ConfidenceValue;
  uncertaintyNote: string | null;
}

export interface AnalysisRequest {
  projectName: string;
  changes: DetectedChange[];
}

export interface AnalysisResponse {
  // Raw, unvalidated model output. comparison.service validates it, whichever
  // analyzer produced it.
  raw: unknown;
  model: string;
  promptTokens?: number;
  completionTokens?: number;
}

// The seam between the comparison workflow and any AI provider. Tests plug in a
// fake; a future RAG-enabled analyzer would implement the same interface.
export interface ChangeAnalyzer {
  analyze(request: AnalysisRequest): Promise<AnalysisResponse>;
}

export type AiErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'AI_AUTH_FAILED'
  | 'AI_TIMEOUT'
  | 'AI_RATE_LIMITED'
  | 'AI_UNAVAILABLE'
  | 'AI_INVALID_RESPONSE'
  | 'AI_ERROR';

// Always carries a message that is safe to show the user. Raw provider errors
// are logged on the server and never stored or returned.
export class AiError extends Error {
  constructor(
    public readonly code: AiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AiError';
  }
}
