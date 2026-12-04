// Step 1 of a comparison: turn document text into comparable "field: value" pairs.
//
// This is deliberately a plain function with a small contract, so a more
// flexible extractor (section-aware, table-aware, ...) can replace it later
// without touching the diff or the AI layer.

export interface ExtractedField {
  key: string; // normalised label, used to match fields across versions
  label: string; // label exactly as written in the document
  value: string; // value as written, trailing full stop removed
  evidence: string; // the exact sentence/line of the document the pair came from
}

// "Project: Cedar Heights" is the document's title line, not a brief field.
const IGNORED_KEYS = new Set(['project']);

// A "Label: value" statement. The colon must be followed by whitespace so that
// URLs and clock times are not mistaken for fields.
const FIELD_PATTERN = /^([A-Za-z][^:\n]{0,59}?):\s+(\S.*?)\s*$/;

// Briefs are often written as one paragraph of sentences ("A: x. B: y."), so
// each line is further split where a full stop is followed by another "Label:".
const SENTENCE_BOUNDARY = /(?<=\.)\s+(?=[A-Za-z][^.:\n]{0,59}:\s)/;

export function normaliseKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, '-');
}

// Used only to decide whether two values are the same. "1,200 sqm" and
// "1200 SQM" are the same fact; "limestone" and "terracotta" are not.
export function normaliseValue(value: string): string {
  return value
    .toLowerCase()
    .replace(/(?<=\d),(?=\d{3}\b)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[.\s]+$/, '')
    .trim();
}

// PDFs (and hard-wrapped text) break sentences across lines, sometimes in the
// middle of a label: "...Clubhouse\narea: 1,350 sqm". Before parsing, a line is
// joined onto the previous one unless
//  - the previous line already ended a sentence (. ! ?), or
//  - the line itself starts a new "Label:" statement with a capital letter
//    (so one-field-per-line files without full stops still parse correctly).
// Known limitation: a label wrapped so that its continuation also starts with a
// capital ("Sales Gallery\nOpening: ...") is read as a field called "Opening".
const NEW_FIELD_LINE = /^[A-Z][^:\n]{0,59}:(\s|$)/;

function unwrapLines(text: string): string[] {
  const lines: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const prev = lines[lines.length - 1];
    if (line && prev && !/[.!?]$/.test(prev) && !NEW_FIELD_LINE.test(line)) {
      lines[lines.length - 1] = `${prev} ${line}`;
    } else {
      lines.push(line);
    }
  }
  return lines;
}

export function extractFields(text: string): ExtractedField[] {
  const fields: ExtractedField[] = [];
  const seen = new Set<string>();

  for (const line of unwrapLines(text)) {
    for (const segment of line.split(SENTENCE_BOUNDARY)) {
      const evidence = segment.trim();
      const match = FIELD_PATTERN.exec(evidence);
      if (!match) continue;

      const label = match[1].trim();
      const key = normaliseKey(label);
      if (!key || IGNORED_KEYS.has(key) || seen.has(key)) continue; // first occurrence wins
      seen.add(key);

      fields.push({ key, label, value: match[2].replace(/\.$/, '').trim(), evidence });
    }
  }
  return fields;
}
