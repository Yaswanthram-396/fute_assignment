import { normaliseValue, type ExtractedField } from './fieldExtractor';

export type ChangeKind = 'CHANGED' | 'ADDED' | 'REMOVED';

// A factual difference. Everything here is computed from the documents, never
// by the AI, and this is the only source of old/new values and evidence.
export interface DetectedChange {
  fieldKey: string;
  fieldName: string;
  changeType: ChangeKind;
  oldValue: string | null;
  newValue: string | null;
  oldEvidence: string | null;
  newEvidence: string | null;
}

export interface UnchangedField {
  field: string;
  value: string;
}

export interface DiffResult {
  changes: DetectedChange[];
  unchanged: UnchangedField[];
}

export function diffFields(oldFields: ExtractedField[], newFields: ExtractedField[]): DiffResult {
  const oldByKey = new Map(oldFields.map((f) => [f.key, f]));
  const newKeys = new Set(newFields.map((f) => f.key));
  const changes: DetectedChange[] = [];
  const unchanged: UnchangedField[] = [];

  for (const next of newFields) {
    const prev = oldByKey.get(next.key);
    if (!prev) {
      changes.push({
        fieldKey: next.key,
        fieldName: next.label,
        changeType: 'ADDED',
        oldValue: null,
        newValue: next.value,
        oldEvidence: null,
        newEvidence: next.evidence,
      });
    } else if (normaliseValue(prev.value) === normaliseValue(next.value)) {
      unchanged.push({ field: next.label, value: next.value });
    } else {
      changes.push({
        fieldKey: next.key,
        fieldName: next.label,
        changeType: 'CHANGED',
        oldValue: prev.value,
        newValue: next.value,
        oldEvidence: prev.evidence,
        newEvidence: next.evidence,
      });
    }
  }

  for (const prev of oldFields) {
    if (newKeys.has(prev.key)) continue;
    changes.push({
      fieldKey: prev.key,
      fieldName: prev.label,
      changeType: 'REMOVED',
      oldValue: prev.value,
      newValue: null,
      oldEvidence: prev.evidence,
      newEvidence: null,
    });
  }

  return { changes, unchanged };
}
