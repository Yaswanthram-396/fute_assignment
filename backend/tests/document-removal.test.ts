import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { setChangeAnalyzer } from '../src/services/ai';
import { fileStorage } from '../src/storage/fileStorage';
import {
  accounts, app, bearer, CEDAR_V1, CEDAR_V2, createProject, deleteProjects, ensureUser, FakeAnalyzer, loginAs, uploadText,
} from './helpers';

// Removing a version that was uploaded by mistake (wrong file or wrong order).

const BETA_DESIGNER = 'tmp-remove-designer@beta.test';
const projectIds: string[] = [];
let designer: string;
let reviewer: string;
let marketing: string;
let betaDesigner: string;

const remove = (token: string, id: string) => request(app).delete(`/api/documents/${id}`).set(bearer(token));
const versions = async (projectId: string) =>
  (await request(app).get(`/api/projects/${projectId}/documents`).set(bearer(designer))).body.data.map((d: { versionNumber: number }) => d.versionNumber);

async function scratch() {
  const id = await createProject(designer, `Remove ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  projectIds.push(id);
  return id;
}

beforeAll(async () => {
  setChangeAnalyzer(new FakeAnalyzer());
  await ensureUser(BETA_DESIGNER, 'DESIGNER', 'beta');
  [designer, reviewer, marketing, betaDesigner] = await Promise.all([
    loginAs(accounts.alphaDesigner.email),
    loginAs(accounts.alphaReviewer.email),
    loginAs(accounts.alphaMarketing.email),
    loginAs(BETA_DESIGNER),
  ]);
});

afterEach(() => setChangeAnalyzer(new FakeAnalyzer()));

afterAll(async () => {
  setChangeAnalyzer(undefined);
  await deleteProjects(projectIds);
  await prisma.user.deleteMany({ where: { email: BETA_DESIGNER } });
  await prisma.$disconnect();
});

describe('removing a document version', () => {
  it('deletes the version and its stored file, and the next upload carries on from what is left', async () => {
    const projectId = await scratch();
    const first = await uploadText(designer, projectId, 'wrong-order.txt', CEDAR_V2);
    await uploadText(designer, projectId, 'second.txt', CEDAR_V1);
    const stored = await prisma.document.findUniqueOrThrow({ where: { id: first } });
    await expect(fileStorage.read(stored.storageKey)).resolves.toBeTruthy();

    const res = await remove(designer, first);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: first });
    expect(await versions(projectId)).toEqual([2]);
    expect(await prisma.document.count({ where: { id: first } })).toBe(0);
    await expect(fileStorage.read(stored.storageKey)).rejects.toThrow();

    await uploadText(designer, projectId, 'third.txt', CEDAR_V2);
    expect(await versions(projectId)).toEqual([3, 2]);
  });

  it('can remove the latest version, which frees its number for the next upload', async () => {
    const projectId = await scratch();
    await uploadText(designer, projectId, 'a.txt', CEDAR_V1);
    const b = await uploadText(designer, projectId, 'b.txt', CEDAR_V2);
    expect((await remove(designer, b)).status).toBe(200);
    await uploadText(designer, projectId, 'b-again.txt', CEDAR_V2);
    expect(await versions(projectId)).toEqual([2, 1]);
  });

  it('is Designer-only, requires a login, and leaves the version in place otherwise', async () => {
    const projectId = await scratch();
    const id = await uploadText(designer, projectId, 'keep.txt', CEDAR_V1);

    expect((await remove(reviewer, id)).status).toBe(403);
    expect((await remove(marketing, id)).status).toBe(403);
    expect((await request(app).delete(`/api/documents/${id}`)).status).toBe(401);
    expect(await versions(projectId)).toEqual([1]);
  });

  it("treats another organisation's document exactly like a missing one", async () => {
    const projectId = await scratch();
    const id = await uploadText(designer, projectId, 'alpha-only.txt', CEDAR_V1);

    const cross = await remove(betaDesigner, id);
    const missing = await remove(betaDesigner, '00000000-0000-4000-8000-000000000000');
    expect(cross.status).toBe(404);
    expect(cross.body).toEqual(missing.body);
    expect((await remove(designer, 'not-a-uuid')).status).toBe(404);
    expect(await versions(projectId)).toEqual([1]);
  });

  it('refuses a version that a comparison has used, because it is part of the review record', async () => {
    const projectId = await scratch();
    const v1 = await uploadText(designer, projectId, 'v1.txt', CEDAR_V1);
    const v2 = await uploadText(designer, projectId, 'v2.txt', CEDAR_V2);
    const cmp = await request(app).post(`/api/projects/${projectId}/compare`).set(bearer(designer)).send({ oldDocumentId: v1, newDocumentId: v2 });
    expect(cmp.status).toBe(201);

    for (const id of [v1, v2]) {
      const res = await remove(designer, id);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DOCUMENT_IN_USE');
    }
    expect(await versions(projectId)).toEqual([2, 1]);
    expect(await prisma.change.count({ where: { comparisonId: cmp.body.data.id } })).toBe(3);
  });

  it('clears a FAILED comparison together with the document, so the pair can be uploaded again', async () => {
    const projectId = await scratch();
    const v1 = await uploadText(designer, projectId, 'v1.txt', CEDAR_V1);
    const v2 = await uploadText(designer, projectId, 'v2.txt', CEDAR_V2);
    const analyzer = new FakeAnalyzer();
    analyzer.behaviour = 'timeout';
    setChangeAnalyzer(analyzer);
    const cmp = await request(app).post(`/api/projects/${projectId}/compare`).set(bearer(designer)).send({ oldDocumentId: v1, newDocumentId: v2 });
    expect(cmp.body.data.status).toBe('FAILED');

    expect((await remove(designer, v2)).status).toBe(200);
    expect(await prisma.comparison.count({ where: { projectId } })).toBe(0);
    expect(await versions(projectId)).toEqual([1]);
  });
});
