import { describe, expect, it } from 'vitest';
import { diffFields } from '../src/services/comparison/documentDiff';
import { extractFields } from '../src/services/comparison/fieldExtractor';
import { CEDAR_V1, CEDAR_V2 } from './helpers';

const diff = (a: string, b: string) => diffFields(extractFields(a), extractFields(b));

describe('field extraction', () => {
  it('reads the brief printed as one paragraph and skips the title line', () => {
    const fields = extractFields(CEDAR_V1);
    expect(fields.map((f) => [f.label, f.value])).toEqual([
      ['Entrance facade', 'limestone'],
      ['Clubhouse area', '1,200 sqm'],
      ['Sales gallery opening', '15 March 2027'],
      ['Apartment mix', '2 and 3 BHK'],
    ]);
  });

  it('reads one field per line as well, including Windows line endings', () => {
    const fields = extractFields('Project: X.\r\nEntrance facade: limestone.\r\nClubhouse area: 1.5 sqm.\r\n');
    expect(fields.map((f) => f.value)).toEqual(['limestone', '1.5 sqm']);
  });

  it('keeps evidence as the exact text from the document', () => {
    const [facade] = extractFields(CEDAR_V1);
    expect(facade.evidence).toBe('Entrance facade: limestone.');
    expect(CEDAR_V1.includes(facade.evidence)).toBe(true);
  });

  it('rejoins lines that a PDF wrapped mid-sentence, even in the middle of a label', () => {
    const wrapped = [
      'Project: Cedar Heights (fictional).',
      'Entrance facade: marble. Clubhouse',
      'area: 1,350 sqm. Sales gallery',
      'opening: 29 March 2027. Apartment mix:',
      '2 and 3 BHK. Parking: 2 levels.',
    ].join('\n');
    expect(extractFields(wrapped).map((f) => [f.label, f.value])).toEqual([
      ['Entrance facade', 'marble'],
      ['Clubhouse area', '1,350 sqm'],
      ['Sales gallery opening', '29 March 2027'],
      ['Apartment mix', '2 and 3 BHK'],
      ['Parking', '2 levels'],
    ]);
  });

  it('keeps one-field-per-line files without full stops apart', () => {
    const fields = extractFields(
      ['Entrance facade: limestone', 'Clubhouse area: 1,200 sqm', 'Apartment mix: 2 and 3 BHK'].join('\n'),
    );
    expect(fields.map((f) => [f.label, f.value])).toEqual([
      ['Entrance facade', 'limestone'],
      ['Clubhouse area', '1,200 sqm'],
      ['Apartment mix', '2 and 3 BHK'],
    ]);
  });

  it('puts a value written on the line after its label with that label', () => {
    expect(extractFields('Entrance facade:\nlimestone.').map((f) => f.value)).toEqual(['limestone']);
  });

  it('does not mistake URLs or times for fields', () => {
    expect(extractFields('See http://example.com for details. Opens at 10:30 sharp.')).toEqual([]);
  });
});

describe('deterministic diff', () => {
  it('identifies the three changed fields in the Cedar Heights documents', () => {
    const { changes } = diff(CEDAR_V1, CEDAR_V2);
    expect(changes.map((c) => [c.fieldName, c.oldValue, c.newValue])).toEqual([
      ['Entrance facade', 'limestone', 'terracotta'],
      ['Clubhouse area', '1,200 sqm', '1,350 sqm'],
      ['Sales gallery opening', '15 March 2027', '22 March 2027'],
    ]);
    for (const c of changes) {
      expect(c.changeType).toBe('CHANGED');
      expect(c.oldEvidence).toContain(c.fieldName);
      expect(c.newEvidence).toContain(c.fieldName);
    }
  });

  it('ignores unchanged fields (Apartment mix) and reports them separately', () => {
    const { changes, unchanged } = diff(CEDAR_V1, CEDAR_V2);
    expect(changes.some((c) => c.fieldKey === 'apartment-mix')).toBe(false);
    expect(unchanged).toEqual([{ field: 'Apartment mix', value: '2 and 3 BHK' }]);
  });

  it('treats formatting-only differences as unchanged', () => {
    const { changes, unchanged } = diff('Clubhouse area: 1,200 sqm.', 'Clubhouse area:  1200   SQM');
    expect(changes).toEqual([]);
    expect(unchanged).toHaveLength(1);
  });

  it('reports no changes for identical documents', () => {
    expect(diff(CEDAR_V1, CEDAR_V1).changes).toEqual([]);
  });

  it('detects fields that were added or removed', () => {
    const { changes } = diff('A field: one. B field: two.', 'B field: two. C field: three.');
    expect(changes.map((c) => [c.fieldKey, c.changeType, c.oldValue, c.newValue, c.oldEvidence, c.newEvidence])).toEqual([
      ['c-field', 'ADDED', null, 'three', null, 'C field: three.'],
      ['a-field', 'REMOVED', 'one', null, 'A field: one.', null],
    ]);
  });

  it('matches fields regardless of label case and punctuation', () => {
    const { changes } = diff('Entrance Facade: limestone.', 'entrance facade: terracotta.');
    expect(changes).toHaveLength(1);
    expect(changes[0].fieldKey).toBe('entrance-facade');
  });
});
