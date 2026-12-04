import OpenAI from 'openai';
import { describe, expect, it, vi } from 'vitest';
import { ANALYSIS_JSON_SCHEMA, validateAnalyses } from '../src/services/ai/analysisSchema';
import { OpenAiChangeAnalyzer } from '../src/services/ai/openaiChangeAnalyzer';
import { AiError, CONFIDENCE_LEVELS, DEPARTMENTS } from '../src/services/ai/types';
import { diffFields } from '../src/services/comparison/documentDiff';
import { extractFields } from '../src/services/comparison/fieldExtractor';
import { CEDAR_V1, CEDAR_V2 } from './helpers';

const { changes } = diffFields(extractFields(CEDAR_V1), extractFields(CEDAR_V2));

const item = (fieldKey: string, over: Record<string, unknown> = {}) => ({
  fieldKey,
  affectedDepartment: 'MARKETING',
  businessImpact: 'Brochures and visuals show the old material.',
  suggestedAction: 'Update marketing materials.',
  impactInferred: true,
  confidence: 'HIGH',
  uncertaintyNote: null,
  ...over,
});
const goodResponse = () => ({ analyses: changes.map((c) => item(c.fieldKey)) });

function expectInvalid(fn: () => unknown, fragment?: string) {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).code).toBe('AI_INVALID_RESPONSE');
    if (fragment) expect((err as AiError).message).toContain(fragment);
    return;
  }
  throw new Error('expected validation to fail');
}

describe('structured output validation', () => {
  it('accepts a complete, well-formed analysis', () => {
    const result = validateAnalyses(goodResponse(), changes);
    expect([...result.keys()]).toEqual(changes.map((c) => c.fieldKey));
  });

  it('rejects the wrong top-level shape', () => {
    expectInvalid(() => validateAnalyses(null, changes));
    expectInvalid(() => validateAnalyses([], changes));
    expectInvalid(() => validateAnalyses({ analyses: 'nope' }, changes));
    expectInvalid(() => validateAnalyses({ analyses: [], extra: 1 }, changes));
  });

  it('rejects unknown enum values and wrong types', () => {
    const bad = goodResponse();
    bad.analyses[0] = item(changes[0].fieldKey, { affectedDepartment: 'LEGAL' });
    expectInvalid(() => validateAnalyses(bad, changes));
    bad.analyses[0] = item(changes[0].fieldKey, { impactInferred: 'yes' });
    expectInvalid(() => validateAnalyses(bad, changes));
    bad.analyses[0] = item(changes[0].fieldKey, { suggestedAction: '   ' });
    expectInvalid(() => validateAnalyses(bad, changes));
  });

  it('rejects a change the model invented (a field that was not detected)', () => {
    const bad = goodResponse();
    bad.analyses.push(item('roof-colour'));
    expectInvalid(() => validateAnalyses(bad, changes), 'roof-colour');
  });

  it('rejects an analysis for the unchanged field', () => {
    const bad = goodResponse();
    bad.analyses.push(item('apartment-mix'));
    expectInvalid(() => validateAnalyses(bad, changes), 'apartment-mix');
  });

  it('rejects missing and duplicate analyses', () => {
    expectInvalid(() => validateAnalyses({ analyses: goodResponse().analyses.slice(1) }, changes), 'no analysis for');
    const dup = goodResponse();
    dup.analyses.push(item(changes[0].fieldKey));
    expectInvalid(() => validateAnalyses(dup, changes), 'duplicate');
  });

  it('requires an explanation whenever the AI is not fully confident or the department is unknown', () => {
    const lowNoNote = goodResponse();
    lowNoNote.analyses[0] = item(changes[0].fieldKey, { confidence: 'LOW' });
    expectInvalid(() => validateAnalyses(lowNoNote, changes), 'uncertain');

    const unknownNoNote = goodResponse();
    unknownNoNote.analyses[0] = item(changes[0].fieldKey, { affectedDepartment: 'UNKNOWN' });
    expectInvalid(() => validateAnalyses(unknownNoNote, changes), 'uncertain');

    const ok = goodResponse();
    ok.analyses[0] = item(changes[0].fieldKey, {
      affectedDepartment: 'UNKNOWN',
      confidence: 'LOW',
      uncertaintyNote: 'The document does not say who owns the facade materials.',
    });
    expect(validateAnalyses(ok, changes).get(changes[0].fieldKey)?.uncertaintyNote).toContain('facade');
  });

  it('ignores any old/new values the model volunteers', () => {
    const sneaky = goodResponse();
    (sneaky.analyses[0] as Record<string, unknown>).oldValue = 'granite';
    (sneaky.analyses[0] as Record<string, unknown>).newValue = 'glass';
    const analysis = validateAnalyses(sneaky, changes).get(changes[0].fieldKey)!;
    expect(analysis).not.toHaveProperty('oldValue');
    expect(analysis).not.toHaveProperty('newValue');
  });

  it('keeps the JSON schema sent to OpenAI in sync with the validator', () => {
    const props = ANALYSIS_JSON_SCHEMA.properties.analyses.items;
    expect(props.additionalProperties).toBe(false);
    expect([...props.required].sort()).toEqual(Object.keys(item('x')).sort());
    expect(Object.keys(props.properties).sort()).toEqual([...props.required].sort());
    expect(props.properties.affectedDepartment.enum).toEqual([...DEPARTMENTS]);
    expect(props.properties.confidence.enum).toEqual([...CONFIDENCE_LEVELS]);
  });
});

// ---------------------------------------------------------------------------
// OpenAiChangeAnalyzer with a fake client: no network, no API key, no cost.
// ---------------------------------------------------------------------------

function fakeClient(impl: () => unknown) {
  const create = vi.fn(async (..._args: unknown[]) => impl());
  return { client: { chat: { completions: { create } } }, create };
}
const completion = (content: string, extra: Record<string, unknown> = {}) => ({
  model: 'gpt-test',
  usage: { prompt_tokens: 120, completion_tokens: 80 },
  choices: [{ finish_reason: 'stop', message: { content, refusal: null } }],
  ...extra,
});
const request = { projectName: 'Cedar Heights', changes };

describe('OpenAI analyzer', () => {
  it('sends only the detected changes, with a strict JSON schema, and returns raw output plus usage', async () => {
    const { client, create } = fakeClient(() => completion(JSON.stringify(goodResponse())));
    const analyzer = new OpenAiChangeAnalyzer({ client, apiKey: 'sk-test', model: 'gpt-test' });

    const result = await analyzer.analyze(request);
    expect(result.raw).toEqual(goodResponse());
    expect(result).toMatchObject({ model: 'gpt-test', promptTokens: 120, completionTokens: 80 });

    const body = create.mock.calls[0][0] as any;
    expect(body.response_format.type).toBe('json_schema');
    expect(body.response_format.json_schema.strict).toBe(true);
    const sent = JSON.parse(body.messages[1].content);
    expect(sent.changes.map((c: any) => c.fieldKey)).toEqual(changes.map((c) => c.fieldKey));
    expect(JSON.stringify(sent)).not.toContain('Apartment mix'); // unchanged field is never sent
    expect(JSON.stringify(sent)).not.toContain('sk-test'); // the key never goes into the prompt
  });

  it('fails clearly, without calling OpenAI, when no API key is configured', async () => {
    // No client is injected, so the analyzer would have to build a real one; it must refuse first.
    const analyzer = new OpenAiChangeAnalyzer({ apiKey: undefined });
    await expect(analyzer.analyze(request)).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
  });

  it.each([
    ['non-JSON text', completion('Sure! Here are the changes...')],
    ['empty content', completion('')],
    ['a refusal', { ...completion(''), choices: [{ finish_reason: 'stop', message: { content: null, refusal: 'I cannot help' } }] }],
    ['a truncated reply', { ...completion('{"analyses": ['), choices: [{ finish_reason: 'length', message: { content: '{"analyses": [' } }] }],
  ])('treats %s as a malformed response', async (_name, response) => {
    const { client } = fakeClient(() => response);
    const analyzer = new OpenAiChangeAnalyzer({ client, apiKey: 'sk-test' });
    await expect(analyzer.analyze(request)).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE' });
  });

  it.each([
    ['a timeout', new OpenAI.APIConnectionTimeoutError(), 'AI_TIMEOUT'],
    ['a rate limit', OpenAI.APIError.generate(429, { message: 'slow down' }, 'slow down', new Headers()), 'AI_RATE_LIMITED'],
    ['a bad key', OpenAI.APIError.generate(401, { message: 'bad key sk-secret' }, 'bad key sk-secret', new Headers()), 'AI_AUTH_FAILED'],
    ['a server error', OpenAI.APIError.generate(503, { message: 'down' }, 'down', new Headers()), 'AI_UNAVAILABLE'],
    ['a connection error', new OpenAI.APIConnectionError({ message: 'ECONNRESET' }), 'AI_UNAVAILABLE'],
    ['an unknown error', new Error('boom'), 'AI_ERROR'],
  ])('maps %s to %s without leaking provider details', async (_name, error, code) => {
    const { client } = fakeClient(() => {
      throw error;
    });
    const analyzer = new OpenAiChangeAnalyzer({ client, apiKey: 'sk-test' });
    const err = await analyzer.analyze(request).catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect(err.code).toBe(code);
    expect(err.message).not.toMatch(/sk-secret|ECONNRESET|boom/);
  });
});
