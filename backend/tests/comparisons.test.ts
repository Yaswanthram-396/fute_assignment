import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { setChangeAnalyzer } from '../src/services/ai';
import { OpenAiChangeAnalyzer } from '../src/services/ai/openaiChangeAnalyzer';
import { AiError, type AnalysisRequest, type ChangeAnalyzer } from '../src/services/ai/types';
import {
  accounts, app, bearer, CEDAR_V1, CEDAR_V2, createProject, deleteProjects, ensureUser, loginAs, makePdf, uploadPdf, uploadText,
} from './helpers';

// Uses the real API and database but a fake analyzer: no OpenAI call, no key, no cost.

const BETA_DESIGNER = 'tmp-cmp-designer@beta.test';
const projectIds: string[] = [];

let designer: string;
let reviewer: string;
let marketing: string;
let betaReviewer: string;
let betaDesigner: string;

// A stand-in for OpenAI. Records every call and returns analyses for whatever
// changes it is given, mapping fields to departments like a sensible model would.
class FakeAnalyzer implements ChangeAnalyzer {
  calls: AnalysisRequest[] = [];
  delayMs = 0;
  behaviour: 'ok' | 'timeout' | 'malformed' | 'invented' | 'sneaky-values' = 'ok';

  async analyze(req: AnalysisRequest) {
    this.calls.push(req);
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.behaviour === 'timeout') throw new AiError('AI_TIMEOUT', 'The AI service took too long to respond. Your documents are safe, please retry.');
    if (this.behaviour === 'malformed') return { raw: { analyses: [{ fieldKey: req.changes[0].fieldKey, affectedDepartment: 'MARKETING' }] }, model: 'fake' };

    const analyses = req.changes.map((c) => ({
      fieldKey: c.fieldKey,
      affectedDepartment: c.fieldKey.includes('gallery') ? 'SALES' : 'MARKETING',
      businessImpact: `${c.fieldName} changed, which may affect customer-facing material.`,
      suggestedAction: `Review materials that mention the ${c.fieldName.toLowerCase()}.`,
      impactInferred: true,
      confidence: 'MEDIUM',
      uncertaintyNote: 'The impact is inferred from the change, not stated in the brief.',
      ...(this.behaviour === 'sneaky-values' ? { oldValue: 'granite', newValue: 'glass' } : {}),
    }));
    if (this.behaviour === 'invented') {
      analyses.push({ ...analyses[0], fieldKey: 'roof-colour' });
    }
    return { raw: { analyses }, model: 'fake-model', promptTokens: 100, completionTokens: 60 };
  }
}

let ai: FakeAnalyzer;

// Creates a project with two uploaded versions, returns the ids.
async function projectWithVersions(v1: string, v2: string) {
  const projectId = await createProject(designer, `Cmp ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  projectIds.push(projectId);
  const oldDocumentId = await uploadText(designer, projectId, 'v1.txt', v1);
  const newDocumentId = await uploadText(designer, projectId, 'v2.txt', v2);
  return { projectId, oldDocumentId, newDocumentId };
}

const compare = (token: string, projectId: string, body: unknown) =>
  request(app).post(`/api/projects/${projectId}/compare`).set(bearer(token)).send(body as object);

beforeAll(async () => {
  ai = new FakeAnalyzer();
  setChangeAnalyzer(ai);
  await ensureUser(BETA_DESIGNER, 'DESIGNER', 'beta');
  [designer, reviewer, marketing, betaReviewer, betaDesigner] = await Promise.all([
    loginAs(accounts.alphaDesigner.email),
    loginAs(accounts.alphaReviewer.email),
    loginAs(accounts.alphaMarketing.email),
    loginAs(accounts.betaReviewer.email),
    loginAs(BETA_DESIGNER),
  ]);
});

// Fresh fake (and call log) for every test.
afterEach(() => {
  ai = new FakeAnalyzer();
  setChangeAnalyzer(ai);
});

afterAll(async () => {
  setChangeAnalyzer(undefined);
  await deleteProjects(projectIds);
  await prisma.user.deleteMany({ where: { email: BETA_DESIGNER } });
  await prisma.$disconnect();
});

describe('comparing the Cedar Heights versions', () => {
  it('finds three changes and one unchanged field, each with evidence from both versions, all PENDING', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const res = await compare(designer, ids.projectId, ids);

    expect(res.status).toBe(201);
    const c = res.body.data;
    expect(c.status).toBe('COMPLETED');
    expect(c.changes).toHaveLength(3);
    expect(c.unchangedFields).toEqual([{ field: 'Apartment mix', value: '2 and 3 BHK' }]);
    expect(c.oldDocument.versionNumber).toBe(1);
    expect(c.newDocument.versionNumber).toBe(2);

    expect(c.changes.map((x: any) => [x.fieldName, x.oldValue, x.newValue])).toEqual([
      ['Entrance facade', 'limestone', 'terracotta'],
      ['Clubhouse area', '1,200 sqm', '1,350 sqm'],
      ['Sales gallery opening', '15 March 2027', '22 March 2027'],
    ]);
    for (const x of c.changes) {
      expect(x.status).toBe('PENDING');
      expect(x.oldEvidence).toBeTruthy();
      expect(x.newEvidence).toBeTruthy();
      expect(CEDAR_V1).toContain(x.oldEvidence);
      expect(CEDAR_V2).toContain(x.newEvidence);
      expect(x.impactInferred).toBe(true);
      expect(x.confidence).toBe('MEDIUM');
    }
    expect(c.changes[2].affectedDepartment).toBe('SALES');
    expect(c).toMatchObject({ aiModel: 'fake-model', promptTokens: 100, completionTokens: 60 });
  });

  it('persists every change as PENDING, linked to its comparison, project and organisation', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const res = await compare(designer, ids.projectId, ids);
    const rows = await prisma.change.findMany({ where: { comparisonId: res.body.data.id } });
    expect(rows).toHaveLength(3);
    const project = await prisma.project.findUniqueOrThrow({ where: { id: ids.projectId } });
    for (const r of rows) {
      expect(r.status).toBe('PENDING');
      expect(r.organisationId).toBe(project.organisationId);
    }
  });

  it('sends only the real differences to the AI, never the unchanged field', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    await compare(designer, ids.projectId, ids);
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0].changes.map((c) => c.fieldKey)).toEqual(['entrance-facade', 'clubhouse-area', 'sales-gallery-opening']);
  });

  it('takes old/new values from the deterministic diff even if the model volunteers different ones', async () => {
    ai.behaviour = 'sneaky-values';
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const res = await compare(designer, ids.projectId, ids);
    expect(res.body.data.status).toBe('COMPLETED');
    expect(res.body.data.changes[0]).toMatchObject({ oldValue: 'limestone', newValue: 'terracotta' });
    expect(JSON.stringify(res.body)).not.toMatch(/granite|glass/);
  });

  it('compares text-based PDFs whose lines wrap mid-sentence, with verified evidence', async () => {
    const projectId = await createProject(designer, `Pdf ${Date.now()}`);
    projectIds.push(projectId);
    const oldDocumentId = await uploadPdf(designer, projectId, 'v1.pdf', makePdf(CEDAR_V1, 38));
    const newDocumentId = await uploadPdf(designer, projectId, 'v2.pdf', makePdf(CEDAR_V2, 38));

    const res = await compare(designer, projectId, { oldDocumentId, newDocumentId });
    expect(res.body.data.status).toBe('COMPLETED');
    expect(res.body.data.changes.map((x: any) => [x.fieldName, x.oldValue, x.newValue])).toEqual([
      ['Entrance facade', 'limestone', 'terracotta'],
      ['Clubhouse area', '1,200 sqm', '1,350 sqm'],
      ['Sales gallery opening', '15 March 2027', '22 March 2027'],
    ]);
    expect(res.body.data.unchangedFields).toEqual([{ field: 'Apartment mix', value: '2 and 3 BHK' }]);
    expect(res.body.data.changes[1].oldEvidence).toBe('Clubhouse area: 1,200 sqm.');
  });

  it('completes without calling the AI when nothing changed', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V1);
    const res = await compare(designer, ids.projectId, ids);
    expect(res.body.data.status).toBe('COMPLETED');
    expect(res.body.data.changes).toEqual([]);
    expect(res.body.data.unchangedFields).toHaveLength(4);
    expect(ai.calls).toHaveLength(0);
  });

  it('reports documents without "Field: value" statements as a failed comparison', async () => {
    const ids = await projectWithVersions('Just some prose about a building.', 'More prose, no fields at all.');
    const res = await compare(designer, ids.projectId, ids);
    expect(res.body.data.status).toBe('FAILED');
    expect(res.body.data.errorCode).toBe('UNSUPPORTED_DOCUMENT_STRUCTURE');
    expect(ai.calls).toHaveLength(0);
  });
});

describe('request validation and access control', () => {
  it('rejects comparing documents of different projects', async () => {
    const a = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const b = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const res = await compare(designer, a.projectId, { oldDocumentId: a.oldDocumentId, newDocumentId: b.newDocumentId });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('DOCUMENTS_NOT_IN_PROJECT');
    expect(ai.calls).toHaveLength(0);
  });

  it('rejects a cross-organisation comparison: Beta cannot compare Alpha documents', async () => {
    const a = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    expect((await compare(betaDesigner, a.projectId, a)).status).toBe(404); // Alpha's project does not exist for Beta

    // Even inside Beta's own project, Alpha's document ids are unknown.
    const betaProject = await createProject(betaDesigner, `Beta cmp ${Date.now()}`);
    projectIds.push(betaProject);
    const betaDoc = await uploadText(betaDesigner, betaProject, 'b.txt', CEDAR_V1);
    const mixed = await compare(betaDesigner, betaProject, { oldDocumentId: betaDoc, newDocumentId: a.newDocumentId });
    expect(mixed.status).toBe(404);
    expect(await prisma.comparison.count({ where: { projectId: betaProject } })).toBe(0);
    expect(ai.calls).toHaveLength(0);
  });

  it('only lets Designers start a comparison', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    expect((await request(app).post(`/api/projects/${ids.projectId}/compare`).send(ids)).status).toBe(401);
    expect((await compare(reviewer, ids.projectId, ids)).status).toBe(403);
    expect((await compare(marketing, ids.projectId, ids)).status).toBe(403);
    expect((await compare(betaReviewer, ids.projectId, ids)).status).toBe(403);
    expect(await prisma.comparison.count({ where: { projectId: ids.projectId } })).toBe(0);
    expect(ai.calls).toHaveLength(0);
  });

  it('rejects identical, reversed and malformed document selections', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const same = await compare(designer, ids.projectId, { oldDocumentId: ids.oldDocumentId, newDocumentId: ids.oldDocumentId });
    expect(same.body.error.code).toBe('SAME_DOCUMENT');
    const reversed = await compare(designer, ids.projectId, { oldDocumentId: ids.newDocumentId, newDocumentId: ids.oldDocumentId });
    expect(reversed.status).toBe(422);
    expect(reversed.body.error.code).toBe('INVALID_VERSION_ORDER');
    const malformed = await compare(designer, ids.projectId, { oldDocumentId: 'nope' });
    expect(malformed.status).toBe(400);
    const unknown = await compare(designer, ids.projectId, {
      oldDocumentId: ids.oldDocumentId,
      newDocumentId: '00000000-0000-4000-8000-000000000000',
    });
    expect(unknown.status).toBe(404);
    expect(ai.calls).toHaveLength(0);
  });

  it('lets Alpha reviewers read a comparison but hides it from Beta', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const created = await compare(designer, ids.projectId, ids);
    const id = created.body.data.id;

    expect((await request(app).get(`/api/comparisons/${id}`).set(bearer(reviewer))).status).toBe(200);
    expect((await request(app).get(`/api/projects/${ids.projectId}/comparisons`).set(bearer(reviewer))).body.data).toHaveLength(1);
    expect((await request(app).get(`/api/comparisons/${id}`).set(bearer(marketing))).status).toBe(403);
    expect((await request(app).get(`/api/comparisons/${id}`).set(bearer(betaReviewer))).status).toBe(404);
    expect((await request(app).get(`/api/projects/${ids.projectId}/comparisons`).set(bearer(betaReviewer))).status).toBe(404);
    expect((await request(app).post(`/api/comparisons/${id}/retry`).set(bearer(betaDesigner))).status).toBe(404);
    expect((await request(app).post(`/api/comparisons/${id}/retry`).set(bearer(reviewer))).status).toBe(403);
  });
});

describe('AI failures, retries and duplicates', () => {
  it('records a timeout as FAILED, keeps the documents, saves no changes, and can be retried', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    ai.behaviour = 'timeout';
    const failed = await compare(designer, ids.projectId, ids);

    expect(failed.status).toBe(201);
    expect(failed.body.data.status).toBe('FAILED');
    expect(failed.body.data.errorCode).toBe('AI_TIMEOUT');
    expect(failed.body.data.errorMessage).toContain('retry');
    expect(failed.body.data.changes).toEqual([]);
    expect(await prisma.document.count({ where: { projectId: ids.projectId } })).toBe(2);

    ai.behaviour = 'ok';
    const retried = await request(app).post(`/api/comparisons/${failed.body.data.id}/retry`).set(bearer(designer));
    expect(retried.status).toBe(200);
    expect(retried.body.data.id).toBe(failed.body.data.id); // same comparison, not a new one
    expect(retried.body.data.status).toBe('COMPLETED');
    expect(retried.body.data.attempts).toBe(2);
    expect(retried.body.data.errorCode).toBeNull();
    expect(retried.body.data.changes).toHaveLength(3);
  });

  it('retrying through the compare endpoint also reuses the failed comparison', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    ai.behaviour = 'timeout';
    const failed = await compare(designer, ids.projectId, ids);
    ai.behaviour = 'ok';
    const again = await compare(designer, ids.projectId, ids);
    expect(again.status).toBe(200);
    expect(again.body.data.id).toBe(failed.body.data.id);
    expect(again.body.data.status).toBe('COMPLETED');
    expect(await prisma.comparison.count({ where: { projectId: ids.projectId } })).toBe(1);
  });

  it('does not duplicate changes or call the AI again when a completed comparison is requested again', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const first = await compare(designer, ids.projectId, ids);
    const second = await compare(designer, ids.projectId, ids);
    const retried = await request(app).post(`/api/comparisons/${first.body.data.id}/retry`).set(bearer(designer));

    expect(second.status).toBe(200);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(retried.body.data.changes).toHaveLength(3);
    expect(ai.calls).toHaveLength(1);
    expect(await prisma.change.count({ where: { comparisonId: first.body.data.id } })).toBe(3);
  });

  it('turns malformed AI output into a FAILED comparison and saves nothing', async () => {
    ai.behaviour = 'malformed';
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const res = await compare(designer, ids.projectId, ids);
    expect(res.body.data.status).toBe('FAILED');
    expect(res.body.data.errorCode).toBe('AI_INVALID_RESPONSE');
    expect(await prisma.change.count({ where: { comparisonId: res.body.data.id } })).toBe(0);
  });

  it('rejects an AI response that invents a change', async () => {
    ai.behaviour = 'invented';
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const res = await compare(designer, ids.projectId, ids);
    expect(res.body.data.status).toBe('FAILED');
    expect(res.body.data.errorCode).toBe('AI_INVALID_RESPONSE');
    expect(res.body.data.errorMessage).toContain('roof-colour');
    expect(await prisma.change.count({ where: { comparisonId: res.body.data.id } })).toBe(0);
  });

  it('fails clearly when the OpenAI API key is missing, and recovers once it is available', async () => {
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    setChangeAnalyzer(new OpenAiChangeAnalyzer({ apiKey: undefined }));
    const failed = await compare(designer, ids.projectId, ids);
    expect(failed.body.data.status).toBe('FAILED');
    expect(failed.body.data.errorCode).toBe('AI_NOT_CONFIGURED');
    expect(JSON.stringify(failed.body)).not.toMatch(/sk-/);

    setChangeAnalyzer(ai);
    const retried = await request(app).post(`/api/comparisons/${failed.body.data.id}/retry`).set(bearer(designer));
    expect(retried.body.data.status).toBe('COMPLETED');
  });

  it('handles simultaneous identical requests with exactly one AI call and one set of changes', async () => {
    ai.delayMs = 400;
    const ids = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const [a, b] = await Promise.all([compare(designer, ids.projectId, ids), compare(designer, ids.projectId, ids)]);

    expect([a.status, b.status].sort()).toEqual([201, 409].sort());
    const conflict = a.status === 409 ? a : b;
    expect(conflict.body.error.code).toBe('COMPARISON_IN_PROGRESS');
    expect(ai.calls).toHaveLength(1);
    expect(await prisma.comparison.count({ where: { projectId: ids.projectId } })).toBe(1);
    expect(await prisma.change.count({ where: { comparison: { projectId: ids.projectId } } })).toBe(3);
  });

  it('enforces uniqueness and project consistency in the database itself', async () => {
    const a = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const b = await projectWithVersions(CEDAR_V1, CEDAR_V2);
    const created = await compare(designer, a.projectId, a);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: accounts.alphaDesigner.email } });
    const project = await prisma.project.findUniqueOrThrow({ where: { id: a.projectId } });

    // second comparison for the same pair
    await expect(
      prisma.comparison.create({
        data: { organisationId: project.organisationId, projectId: a.projectId, oldDocumentId: a.oldDocumentId, newDocumentId: a.newDocumentId, createdById: user.id },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    // a comparison whose document belongs to another project
    await expect(
      prisma.comparison.create({
        data: { organisationId: project.organisationId, projectId: a.projectId, oldDocumentId: a.oldDocumentId, newDocumentId: b.newDocumentId, createdById: user.id },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });

    // the same field twice in one comparison
    const existing = await prisma.change.findFirstOrThrow({ where: { comparisonId: created.body.data.id } });
    const { id: _id, createdAt: _c, ...copy } = existing;
    await expect(prisma.change.create({ data: copy })).rejects.toMatchObject({ code: 'P2002' });

    // a change attached to a comparison of another organisation
    const beta = await prisma.organisation.findUniqueOrThrow({ where: { slug: 'beta' } });
    await expect(prisma.change.create({ data: { ...copy, organisationId: beta.id, fieldKey: 'other' } })).rejects.toMatchObject({ code: 'P2003' });
  });
});
