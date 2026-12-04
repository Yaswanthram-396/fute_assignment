import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { setChangeAnalyzer } from '../src/services/ai';
import {
  accounts, app, bearer, CEDAR_V1, CEDAR_V2, createProject, deleteProjects, FakeAnalyzer, loginAs, uploadText,
} from './helpers';

// Real API and database, fake analyzer (no OpenAI call).
// A review is one whole comparison (project update). It is approved or rejected
// as a unit; there is no per-change decision.

const projectIds: string[] = [];
let designer: string;
let reviewer: string;
let marketing: string;
let betaReviewer: string;
let reviewerId: string;
let alphaOrgId: string;
let betaOrgId: string;

type Setup = { projectId: string; comparisonId: string; changeIds: string[] };

// A project with Cedar Heights v1 and v2, compared. Gives three PENDING changes
// in order: Entrance facade, Clubhouse area, Sales gallery opening.
async function pendingUpdate(): Promise<Setup> {
  const projectId = await createProject(designer, `Rev ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  projectIds.push(projectId);
  const oldDocumentId = await uploadText(designer, projectId, 'v1.txt', CEDAR_V1);
  const newDocumentId = await uploadText(designer, projectId, 'v2.txt', CEDAR_V2);
  const res = await request(app)
    .post(`/api/projects/${projectId}/compare`)
    .set(bearer(designer))
    .send({ oldDocumentId, newDocumentId });
  if (res.status !== 201) throw new Error(`compare failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    projectId,
    comparisonId: res.body.data.id,
    changeIds: res.body.data.changes.map((c: { id: string }) => c.id),
  };
}

const decide = (token: string, comparisonId: string, body: unknown) =>
  request(app).patch(`/api/reviews/${comparisonId}/decision`).set(bearer(token)).send(body as object);

const statuses = async (changeIds: string[]) =>
  (await prisma.change.findMany({ where: { id: { in: changeIds } }, orderBy: { position: 'asc' } })).map((c) => c.status);
const approvalCount = (changeIds: string[]) => prisma.approval.count({ where: { changeId: { in: changeIds } } });

beforeAll(async () => {
  setChangeAnalyzer(new FakeAnalyzer());
  [designer, reviewer, marketing, betaReviewer] = await Promise.all([
    loginAs(accounts.alphaDesigner.email),
    loginAs(accounts.alphaReviewer.email),
    loginAs(accounts.alphaMarketing.email),
    loginAs(accounts.betaReviewer.email),
  ]);
  reviewerId = (await prisma.user.findUniqueOrThrow({ where: { email: accounts.alphaReviewer.email } })).id;
  alphaOrgId = (await prisma.organisation.findUniqueOrThrow({ where: { slug: 'alpha' } })).id;
  betaOrgId = (await prisma.organisation.findUniqueOrThrow({ where: { slug: 'beta' } })).id;
});

afterEach(() => setChangeAnalyzer(new FakeAnalyzer()));

afterAll(async () => {
  setChangeAnalyzer(undefined);
  await deleteProjects(projectIds);
  await prisma.$disconnect();
});

describe('approving and rejecting a whole update', () => {
  it('approves every change at once, with or without a comment', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();

    const res = await decide(reviewer, comparisonId, { decision: 'APPROVED', comment: 'Looks right.' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('APPROVED');
    expect(res.body.data.decision).toMatchObject({ decision: 'APPROVED', comment: 'Looks right.', reviewer: { id: reviewerId } });
    expect(res.body.data.changes.map((c: { status: string }) => c.status)).toEqual(['APPROVED', 'APPROVED', 'APPROVED']);
    expect(await statuses(changeIds)).toEqual(['APPROVED', 'APPROVED', 'APPROVED']);
    expect(await approvalCount(changeIds)).toBe(3); // one audit row per change

    const second = await pendingUpdate();
    const noComment = await decide(reviewer, second.comparisonId, { decision: 'APPROVED' });
    expect(noComment.status).toBe(200);
    expect(noComment.body.data.decision.comment).toBeNull();
  });

  it('rejects every change at once, with a trimmed comment', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();

    const res = await decide(reviewer, comparisonId, { decision: 'REJECTED', comment: '  Dates not confirmed with sales.  ' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('REJECTED');
    expect(res.body.data.decision).toMatchObject({ decision: 'REJECTED', comment: 'Dates not confirmed with sales.' });
    expect(await statuses(changeIds)).toEqual(['REJECTED', 'REJECTED', 'REJECTED']);
    expect(await approvalCount(changeIds)).toBe(3);
  });

  it('has no way to decide a single change: the per-change route is gone and extra fields are ignored', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();

    const old = await request(app).patch(`/api/changes/${changeIds[0]}/decision`).set(bearer(reviewer)).send({ decision: 'APPROVED' });
    expect(old.status).toBe(404);
    expect(await statuses(changeIds)).toEqual(['PENDING', 'PENDING', 'PENDING']);

    // A client cannot pick a subset: only decision and comment are read.
    const res = await decide(reviewer, comparisonId, { decision: 'APPROVED', changeIds: [changeIds[0]], changeId: changeIds[0] });
    expect(res.status).toBe(200);
    expect(await statuses(changeIds)).toEqual(['APPROVED', 'APPROVED', 'APPROVED']);
  });

  it('is all or nothing: if any part of the decision cannot be saved, no change is touched', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();
    // A stray approval row on one change makes the audit insert fail midway.
    await prisma.approval.create({ data: { organisationId: alphaOrgId, changeId: changeIds[2], reviewerId, decision: 'REJECTED', comment: 'stray' } });

    const res = await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    expect(res.status).toBe(500);
    expect(await statuses(changeIds)).toEqual(['PENDING', 'PENDING', 'PENDING']); // rolled back
    expect(await approvalCount(changeIds)).toBe(1); // only the stray row
    expect(await prisma.notification.count({ where: { change: { comparisonId } } })).toBe(0);
  });

  it('requires a comment to reject, and changes nothing when it is missing', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();

    for (const body of [{ decision: 'REJECTED' }, { decision: 'REJECTED', comment: '' }, { decision: 'REJECTED', comment: '    ' }]) {
      const res = await decide(reviewer, comparisonId, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details[0].path).toBe('comment');
    }
    expect(await statuses(changeIds)).toEqual(['PENDING', 'PENDING', 'PENDING']);
    expect(await approvalCount(changeIds)).toBe(0);
  });

  it('rejects unknown decisions, over-long comments and a non-UUID id', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();
    expect((await decide(reviewer, comparisonId, { decision: 'PENDING' })).status).toBe(400);
    expect((await decide(reviewer, comparisonId, { decision: 'maybe' })).status).toBe(400);
    expect((await decide(reviewer, comparisonId, {})).status).toBe(400);
    expect((await decide(reviewer, comparisonId, { decision: 'APPROVED', comment: 'x'.repeat(1001) })).status).toBe(400);
    expect((await decide(reviewer, 'not-a-uuid', { decision: 'APPROVED' })).status).toBe(404);
    expect(await statuses(changeIds)).toEqual(['PENDING', 'PENDING', 'PENDING']);
  });
});

describe('who may decide', () => {
  it('forbids Designer and Marketing, and requires a login, leaving every change PENDING', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();

    const asDesigner = await decide(designer, comparisonId, { decision: 'APPROVED' });
    expect(asDesigner.status).toBe(403);
    expect(asDesigner.body.error.code).toBe('FORBIDDEN');
    expect((await decide(marketing, comparisonId, { decision: 'APPROVED' })).status).toBe(403);
    expect((await decide(designer, comparisonId, { decision: 'REJECTED', comment: 'nope' })).status).toBe(403);
    expect((await request(app).patch(`/api/reviews/${comparisonId}/decision`).send({ decision: 'APPROVED' })).status).toBe(401);
    expect((await request(app).patch(`/api/reviews/${comparisonId}/decision`).set(bearer('garbage')).send({ decision: 'APPROVED' })).status).toBe(401);

    expect(await statuses(changeIds)).toEqual(['PENDING', 'PENDING', 'PENDING']);
    expect(await approvalCount(changeIds)).toBe(0);
  });

  it('keeps the review queue and detail reviewer-only', async () => {
    const { comparisonId } = await pendingUpdate();
    for (const token of [designer, marketing]) {
      expect((await request(app).get('/api/reviews').set(bearer(token))).status).toBe(403);
      expect((await request(app).get(`/api/reviews/${comparisonId}`).set(bearer(token))).status).toBe(403);
    }
    expect((await request(app).get('/api/reviews')).status).toBe(401);
  });

  it('ignores a reviewer, organisation or status supplied in the request body', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();
    const betaReviewerId = (await prisma.user.findUniqueOrThrow({ where: { email: accounts.betaReviewer.email } })).id;

    const res = await decide(reviewer, comparisonId, {
      decision: 'APPROVED',
      reviewerId: betaReviewerId,
      organisationId: betaOrgId,
      status: 'REJECTED',
      createdAt: '2001-01-01T00:00:00Z',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('APPROVED');

    const rows = await prisma.approval.findMany({ where: { changeId: { in: changeIds } } });
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.reviewerId).toBe(reviewerId);
      expect(row.organisationId).toBe(alphaOrgId);
      expect(row.createdAt.getFullYear()).toBeGreaterThan(2020);
    }
  });

  it('forbids reviewing an update from a comparison you started yourself', async () => {
    const { changeIds, comparisonId } = await pendingUpdate();
    await prisma.comparison.update({ where: { id: comparisonId }, data: { createdById: reviewerId } });

    const res = await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/yourself/);
    expect(await statuses(changeIds)).toEqual(['PENDING', 'PENDING', 'PENDING']);
    expect(await approvalCount(changeIds)).toBe(0);
  });
});

describe('organisation isolation', () => {
  it('hides Alpha updates from the Beta reviewer, exactly like a missing id', async () => {
    const { comparisonId } = await pendingUpdate();
    const unknownId = '00000000-0000-4000-8000-000000000000';

    const missing = await request(app).get(`/api/reviews/${unknownId}`).set(bearer(betaReviewer));
    const detail = await request(app).get(`/api/reviews/${comparisonId}`).set(bearer(betaReviewer));
    expect(detail.status).toBe(404);
    expect(detail.body).toEqual(missing.body);
  });

  it('cannot be decided from Beta, and nothing changes', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();
    const res = await decide(betaReviewer, comparisonId, { decision: 'APPROVED' });
    expect(res.status).toBe(404);
    expect(await statuses(changeIds)).toEqual(['PENDING', 'PENDING', 'PENDING']);
    expect(await approvalCount(changeIds)).toBe(0);
  });

  it('keeps Alpha updates out of the Beta list, filter and approved feed', async () => {
    const { projectId, comparisonId } = await pendingUpdate();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });

    for (const status of ['PENDING', 'APPROVED', 'REJECTED']) {
      const list = await request(app).get('/api/reviews').query({ status }).set(bearer(betaReviewer));
      expect(list.status).toBe(200);
      expect(list.body.data.items.every((i: { project: { id: string } }) => i.project.id !== projectId)).toBe(true);
    }
    const byProject = await request(app).get('/api/reviews').query({ projectId }).set(bearer(betaReviewer));
    expect(byProject.body.data.items).toEqual([]);
    expect(byProject.body.data.counts).toEqual({ PENDING: 0, APPROVED: 0, REJECTED: 0 });

    const feed = await request(app).get('/api/changes/approved').query({ projectId }).set(bearer(betaReviewer));
    expect(feed.body.data).toEqual([]);
  });
});

describe('repeated and conflicting decisions', () => {
  it('refuses to decide an update twice, whichever way', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();

    expect((await decide(reviewer, comparisonId, { decision: 'APPROVED' })).status).toBe(200);
    const again = await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_DECIDED');
    const flip = await decide(reviewer, comparisonId, { decision: 'REJECTED', comment: 'changed my mind' });
    expect(flip.status).toBe(409);
    expect(await statuses(changeIds)).toEqual(['APPROVED', 'APPROVED', 'APPROVED']);
    expect(await approvalCount(changeIds)).toBe(3);
  });

  it('lets exactly one of several simultaneous decisions win, and never a mixed result', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();
    const results = await Promise.all([
      decide(reviewer, comparisonId, { decision: 'APPROVED' }),
      decide(reviewer, comparisonId, { decision: 'REJECTED', comment: 'racing' }),
      decide(reviewer, comparisonId, { decision: 'APPROVED' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await approvalCount(changeIds)).toBe(3);
    // Every change ends with the same decision, the one that won.
    const rows = await prisma.approval.findMany({ where: { changeId: { in: changeIds } } });
    expect(new Set(rows.map((r) => r.decision)).size).toBe(1);
    expect(new Set(await statuses(changeIds))).toEqual(new Set([rows[0].decision]));
  });
});

describe('decision history', () => {
  it('records the right reviewer and a timestamp from the moment of the decision', async () => {
    const { comparisonId } = await pendingUpdate();
    const before = Date.now();
    await decide(reviewer, comparisonId, { decision: 'REJECTED', comment: 'Needs legal sign-off.' });
    const after = Date.now();

    const res = await request(app).get(`/api/reviews/${comparisonId}`).set(bearer(reviewer));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('REJECTED');
    const entry = res.body.data.decision;
    expect(entry.decision).toBe('REJECTED');
    expect(entry.comment).toBe('Needs legal sign-off.');
    expect(entry.reviewer).toEqual({ id: reviewerId, name: expect.any(String) });
    const at = new Date(entry.createdAt).getTime();
    expect(at).toBeGreaterThanOrEqual(before - 1000);
    expect(at).toBeLessThanOrEqual(after + 1000);
  });

  it('is empty for a pending update, with all its changes in order', async () => {
    const { comparisonId } = await pendingUpdate();
    const res = await request(app).get(`/api/reviews/${comparisonId}`).set(bearer(reviewer));
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.decision).toBeNull();
    expect(res.body.data.changes.map((c: { fieldName: string }) => c.fieldName)).toEqual([
      'Entrance facade',
      'Clubhouse area',
      'Sales gallery opening',
    ]);
    expect(res.body.data.oldDocument.versionNumber).toBe(1);
    expect(res.body.data.newDocument.versionNumber).toBe(2);
  });

  it('shows the decision to the Designer on the comparison, including the rejection reason', async () => {
    const { comparisonId } = await pendingUpdate();
    await decide(reviewer, comparisonId, { decision: 'REJECTED', comment: 'Wrong figure.' });

    const res = await request(app).get(`/api/comparisons/${comparisonId}`).set(bearer(designer));
    expect(res.status).toBe(200);
    for (const change of res.body.data.changes) {
      expect(change.status).toBe('REJECTED');
      expect(change.approvals[0]).toMatchObject({ decision: 'REJECTED', comment: 'Wrong figure.' });
    }
  });
});

describe('review queue', () => {
  it('lists one row per update with project, versions, change count, departments and status', async () => {
    const { projectId, comparisonId } = await pendingUpdate();
    const res = await request(app).get('/api/reviews').query({ projectId }).set(bearer(reviewer));
    expect(res.status).toBe(200);
    expect(res.body.data.counts).toEqual({ PENDING: 1, APPROVED: 0, REJECTED: 0 });
    expect(res.body.data.items).toHaveLength(1);
    const [first] = res.body.data.items;
    expect(first).toMatchObject({
      id: comparisonId,
      oldVersion: 1,
      newVersion: 2,
      changeCount: 3,
      status: 'PENDING',
      decision: null,
      project: { id: projectId },
    });
    expect(first.departments.sort()).toEqual(['MARKETING', 'SALES']);
    expect(first.createdAt).toBeTruthy();
  });

  it('filters by status, department and date, and counts per status', async () => {
    const a = await pendingUpdate();
    const get = (q: Record<string, string>) => request(app).get('/api/reviews').query(q).set(bearer(reviewer));
    await decide(reviewer, a.comparisonId, { decision: 'APPROVED' });

    const approved = await get({ projectId: a.projectId, status: 'APPROVED' });
    expect(approved.body.data.items.map((i: { id: string }) => i.id)).toEqual([a.comparisonId]);
    expect(approved.body.data.items[0].decision).toMatchObject({ decision: 'APPROVED', reviewer: { id: reviewerId } });
    expect((await get({ projectId: a.projectId })).body.data.items).toEqual([]); // nothing pending any more

    const b = await pendingUpdate();
    await decide(reviewer, b.comparisonId, { decision: 'REJECTED', comment: 'no' });
    const rejected = await get({ projectId: b.projectId, status: 'REJECTED' });
    expect(rejected.body.data.items[0].decision.comment).toBe('no');
    expect(rejected.body.data.counts).toEqual({ PENDING: 0, APPROVED: 0, REJECTED: 1 });

    const c = await pendingUpdate();
    // The fake analyzer sends the gallery date to SALES, the rest to MARKETING.
    expect((await get({ projectId: c.projectId, department: 'SALES' })).body.data.items).toHaveLength(1);
    expect((await get({ projectId: c.projectId, department: 'OPERATIONS' })).body.data.items).toHaveLength(0);

    const today = new Date().toISOString().slice(0, 10);
    expect((await get({ projectId: c.projectId, from: today, to: today })).body.data.items).toHaveLength(1);
    expect((await get({ projectId: c.projectId, to: '2000-01-01' })).body.data.items).toHaveLength(0);
    expect((await get({ projectId: c.projectId, from: '2999-01-01' })).body.data.items).toHaveLength(0);

    expect((await get({ status: 'DONE' })).status).toBe(400);
    expect((await get({ department: 'LEGAL' })).status).toBe(400);
    expect((await get({ from: 'yesterday' })).status).toBe(400);
    expect((await get({ projectId: 'abc' })).status).toBe(400);
  });
});

describe('approved-change feed', () => {
  it('returns only approved changes, never those of a pending or rejected update', async () => {
    const approvedUpdate = await pendingUpdate();
    const rejectedUpdate = await pendingUpdate();
    const pendingOne = await pendingUpdate();
    await decide(reviewer, approvedUpdate.comparisonId, { decision: 'APPROVED', comment: 'ok' });
    await decide(reviewer, rejectedUpdate.comparisonId, { decision: 'REJECTED', comment: 'no' });

    for (const token of [reviewer, marketing, designer]) {
      const feed = (p: string) => request(app).get('/api/changes/approved').query({ projectId: p }).set(bearer(token));
      const ok = await feed(approvedUpdate.projectId);
      expect(ok.status).toBe(200);
      expect(ok.body.data).toHaveLength(3);
      expect(ok.body.data[0]).toMatchObject({
        fieldName: 'Entrance facade',
        oldValue: 'limestone',
        newValue: 'terracotta',
        reviewerComment: 'ok',
        approvedBy: { id: reviewerId },
        project: { id: approvedUpdate.projectId },
      });
      expect(ok.body.data[0].approvedAt).toBeTruthy();
      expect((await feed(rejectedUpdate.projectId)).body.data).toEqual([]);
      expect((await feed(pendingOne.projectId)).body.data).toEqual([]);
    }
  });

  it('cannot be tricked into returning other statuses through the query string', async () => {
    const { projectId, comparisonId } = await pendingUpdate();
    await decide(reviewer, comparisonId, { decision: 'REJECTED', comment: 'no' });

    const res = await request(app).get('/api/changes/approved').query({ projectId, status: 'REJECTED' }).set(bearer(marketing));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it('filters by department and approval date, and requires a login', async () => {
    const { projectId, comparisonId } = await pendingUpdate();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    const get = (q: Record<string, string>) =>
      request(app).get('/api/changes/approved').query({ projectId, ...q }).set(bearer(marketing));

    expect((await get({})).body.data).toHaveLength(3);
    const sales = await get({ department: 'SALES' });
    expect(sales.body.data.map((c: { fieldName: string }) => c.fieldName)).toEqual(['Sales gallery opening']);
    expect((await get({ from: '2999-01-01' })).body.data).toEqual([]);
    expect((await get({ department: 'LEGAL' })).status).toBe(400);
    expect((await request(app).get('/api/changes/approved')).status).toBe(401);
  });
});

describe('database guarantees behind the workflow', () => {
  it('allows only one approval row per change', async () => {
    const { comparisonId, changeIds } = await pendingUpdate();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    await expect(
      prisma.approval.create({ data: { organisationId: alphaOrgId, changeId: changeIds[0], reviewerId, decision: 'REJECTED', comment: 'dup' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it("rejects an approval recorded under a different organisation than the change's", async () => {
    const { changeIds } = await pendingUpdate();
    await expect(
      prisma.approval.create({ data: { organisationId: betaOrgId, changeId: changeIds[0], reviewerId, decision: 'APPROVED' } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    expect(await approvalCount(changeIds)).toBe(0);
  });
});
