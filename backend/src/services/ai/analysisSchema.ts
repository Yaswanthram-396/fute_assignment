import { z } from 'zod';
import type { DetectedChange } from '../comparison/documentDiff';
import { AiError, CONFIDENCE_LEVELS, DEPARTMENTS, type ChangeAnalysis } from './types';

const text = (max: number) => z.string().trim().min(1).max(max);

const analysisItem = z.object({
  fieldKey: z.string().min(1),
  affectedDepartment: z.enum(DEPARTMENTS),
  businessImpact: text(500),
  suggestedAction: text(300),
  impactInferred: z.boolean(),
  confidence: z.enum(CONFIDENCE_LEVELS),
  uncertaintyNote: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .transform((v) => (v ? v : null)),
});

const analysisResponse = z.object({ analyses: z.array(analysisItem) }).strict();

// The JSON Schema sent to OpenAI (strict structured outputs). Kept in sync by
// hand with the zod schema above, and checked by a unit test. Strict mode
// needs every property listed in `required` and additionalProperties: false.
export const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['analyses'],
  properties: {
    analyses: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'fieldKey',
          'affectedDepartment',
          'businessImpact',
          'suggestedAction',
          'impactInferred',
          'confidence',
          'uncertaintyNote',
        ],
        properties: {
          fieldKey: { type: 'string' },
          affectedDepartment: { type: 'string', enum: [...DEPARTMENTS] },
          businessImpact: { type: 'string' },
          suggestedAction: { type: 'string' },
          impactInferred: { type: 'boolean' },
          confidence: { type: 'string', enum: [...CONFIDENCE_LEVELS] },
          uncertaintyNote: { type: ['string', 'null'] },
        },
      },
    },
  },
} as const;

const invalid = (why: string) =>
  new AiError('AI_INVALID_RESPONSE', `The AI returned an unusable analysis (${why}). You can retry the comparison.`);

// Checks the model's output against the facts we already established.
//  - shape and enums must match the schema exactly
//  - it must cover every detected change exactly once
//  - it must not mention any field we did not detect (an invented change)
//  - uncertainty has to be stated, not hidden
// Anything else throws, so nothing half-valid is ever saved.
export function validateAnalyses(raw: unknown, detected: DetectedChange[]): Map<string, ChangeAnalysis> {
  const parsed = analysisResponse.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw invalid(`${first.path.join('.') || 'response'}: ${first.message}`);
  }

  const expected = new Set(detected.map((c) => c.fieldKey));
  const byKey = new Map<string, ChangeAnalysis>();

  for (const item of parsed.data.analyses) {
    if (!expected.has(item.fieldKey)) throw invalid(`it referred to a field that was not detected: "${item.fieldKey}"`);
    if (byKey.has(item.fieldKey)) throw invalid(`duplicate analysis for "${item.fieldKey}"`);

    const needsNote = item.confidence !== 'HIGH' || item.affectedDepartment === 'UNKNOWN';
    if (needsNote && !item.uncertaintyNote) {
      throw invalid(`"${item.fieldKey}" is uncertain but gives no explanation`);
    }
    byKey.set(item.fieldKey, item);
  }

  for (const key of expected) {
    if (!byKey.has(key)) throw invalid(`no analysis for "${key}"`);
  }
  return byKey;
}
