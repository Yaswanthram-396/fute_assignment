import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { setChangeAnalyzer } from '../src/services/ai';
import {
  accounts, app, bearer, CEDAR_V1, CEDAR_V2, createProject, deleteProjects, FakeAnalyzer, loginAs, uploadText,
} from './helpers';

// Real API and database, fake analyzer (no OpenAI call).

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
async function pendingChanges(): Promise<Setup> {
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

const decide = (token: string, changeId: string, body: unknown) =>
  request(app).patch(`/api/changes/${changeId}/decision`).set(bearer(token)).send(body as object);

const statusOf = async (changeId: string) => (await prisma.change.findUniqueOrThrow({ where: { id: changeId } })).status;
const approvalCount = (changeId: string) => prisma.approval.count({ where: { changeId } });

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

describe('approving and rejecting', () => {
  it('lets a reviewer approve a change, with or without a comment', async () => {
    const { changeIds } = await pendingChanges();

    const res = await decide(reviewer, changeIds[0], { decision: 'APPROVED', comment: 'Looks right.' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('APPROVED');
    expect(res.body.data.history).toHaveLength(1);
    expect(res.body.data.history[0]).toMatchObject({ decision: 'APPROVED', comment: 'Looks right.', reviewer: { id: reviewerId } });

    const noComment = await decide(reviewer, changeIds[1], { decision: 'APPROVED' });
    expect(noComment.status).toBe(200);
    expect(noComment.body.data.history[0].comment).toBeNull();
    expect(await statusOf(changeIds[0])).toBe('APPROVED');
  });

  it('lets a reviewer reject a change with a comment', async () => {
    const { changeIds } = await pendingChanges();

    const res = await decide(reviewer, changeIds[2], { decision: 'REJECTED', comment: '  Date not confirmed with sales.  ' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('REJECTED');
    // The comment is trimmed before it is stored.
    expect(res.body.data.history[0]).toMatchObject({ decision: 'REJECTED', comment: 'Date not confirmed with sales.' });
    expect(await statusOf(changeIds[2])).toBe('REJECTED');
  });

  it('requires a comment to reject, and changes nothing when it is missing', async () => {
    const { changeIds } = await pendingChanges();
    const [id] = changeIds;

    for (const body of [{ decision: 'REJECTED' }, { decision: 'REJECTED', comment: '' }, { decision: 'REJECTED', comment: '    ' }]) {
      const res = await decide(reviewer, id, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details[0].path).toBe('comment');
    }
    expect(await statusOf(id)).toBe('PENDING');
    expect(await approvalCount(id)).toBe(0);
  });

  it('rejects unknown decisions, over-long comments and a non-UUID id', async () => {
    const { changeIds } = await pendingChanges();
    expect((await decide(reviewer, changeIds[0], { decision: 'PENDING' })).status).toBe(400);
    expect((await decide(reviewer, changeIds[0], { decision: 'maybe' })).status).toBe(400);
    expect((await decide(reviewer, changeIds[0], {})).status).toBe(400);
    expect((await decide(reviewer, changeIds[0], { decision: 'APPROVED', comment: 'x'.repeat(1001) })).status).toBe(400);
    expect((await decide(reviewer, 'not-a-uuid', { decision: 'APPROVED' })).status).toBe(404);
    expect(await statusOf(changeIds[0])).toBe('PENDING');
  });
});

describe('who may decide', () => {
  it('forbids Designer and Marketing, and requires a login, leaving the change PENDING', async () => {
    const { changeIds } = await pendingChanges();
    const [id] = changeIds;

    const asDesigner = await decide(designer, id, { decision: 'APPROVED' });
    expect(asDesigner.status).toBe(403);
    expect(asDesigner.body.error.code).toBe('FORBIDDEN');
    expect((await decide(marketing, id, { decision: 'APPROVED' })).status).toBe(403);
    expect((await decide(designer, id, { decision: 'REJECTED', comment: 'nope' })).status).toBe(403);
    expect((await request(app).patch(`/api/changes/${id}/decision`).send({ decision: 'APPROVED' })).status).toBe(401);
    expect((await request(app).patch(`/api/changes/${id}/decision`).set(bearer('garbage')).send({ decision: 'APPROVED' })).status).toBe(401);

    expect(await statusOf(id)).toBe('PENDING');
    expect(await approvalCount(id)).toBe(0);
  });

  it('keeps the review queue and detail reviewer-only', async () => {
    const { changeIds } = await pendingChanges();
    for (const token of [designer, marketing]) {
      expect((await request(app).get('/api/reviews').set(bearer(token))).status).toBe(403);
      expect((await request(app).get(`/api/reviews/${changeIds[0]}`).set(bearer(token))).status).toBe(403);
    }
    expect((await request(app).get('/api/reviews')).status).toBe(401);
  });

  it('ignores a reviewer, organisation or status supplied in the request body', async () => {
    const { changeIds } = await pendingChanges();
    const betaReviewerId = (await prisma.user.findUniqueOrThrow({ where: { email: accounts.betaReviewer.email } })).id;

    const res = await decide(reviewer, changeIds[0], {
      decision: 'APPROVED',
      reviewerId: betaReviewerId,
      organisationId: betaOrgId,
      status: 'REJECTED',
      createdAt: '2001-01-01T00:00:00Z',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('APPROVED');

    const row = await prisma.approval.findFirstOrThrow({ where: { changeId: changeIds[0] } });
    expect(row.reviewerId).toBe(reviewerId);
    expect(row.organisationId).toBe(alphaOrgId);
    expect(row.createdAt.getFullYear()).toBeGreaterThan(2020);
  });

  it('forbids reviewing a change from a comparison you started yourself', async () => {
    const { changeIds, comparisonId } = await pendingChanges();
    await prisma.comparison.update({ where: { id: comparisonId }, data: { createdById: reviewerId } });

    const res = await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/yourself/);
    expect(await statusOf(changeIds[0])).toBe('PENDING');
    expect(await approvalCount(changeIds[0])).toBe(0);
  });
});

describe('organisation isolation', () => {
  it('hides Alpha changes from the Beta reviewer on every endpoint, exactly like a missing id', async () => {
    const { changeIds } = await pendingChanges();
    const [id] = changeIds;
    const unknownId = '00000000-0000-4000-8000-000000000000';

    const missing = await request(app).get(`/api/reviews/${unknownId}`).set(bearer(betaReviewer));
    const detail = await request(app).get(`/api/reviews/${id}`).set(bearer(betaReviewer));
    expect(detail.status).toBe(404);
    expect(detail.body).toEqual(missing.body);

    const history = await request(app).get(`/api/changes/${id}/history`).set(bearer(betaReviewer));
    const missingHistory = await request(app).get(`/api/changes/${unknownId}/history`).set(bearer(betaReviewer));
    expect(history.status).toBe(404);
    expect(history.body).toEqual(missingHistory.body);
  });

  it('cannot be decided from Beta, and nothing changes', async () => {
    const { changeIds } = await pendingChanges();
    const res = await decide(betaReviewer, changeIds[0], { decision: 'APPROVED' });
    expect(res.status).toBe(404);
    expect(await statusOf(changeIds[0])).toBe('PENDING');
    expect(await approvalCount(changeIds[0])).toBe(0);
  });

  it('keeps Alpha changes out of the Beta list, filter and approved feed', async () => {
    const { projectId, changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });

    for (const status of ['PENDING', 'APPROVED', 'REJECTED']) {
      const list = await request(app).get('/api/reviews').query({ status }).set(bearer(betaReviewer));
      expect(list.status).toBe(200);
      expect(list.body.data.items.every((i: { project: { id: string } }) => i.project.id !== projectId)).toBe(true);
    }
    // Filtering by an Alpha project id from Beta simply finds nothing.
    const byProject = await request(app).get('/api/reviews').query({ projectId }).set(bearer(betaReviewer));
    expect(byProject.body.data.items).toEqual([]);
    expect(byProject.body.data.counts).toEqual({ PENDING: 0, APPROVED: 0, REJECTED: 0 });

    const feed = await request(app).get('/api/changes/approved').query({ projectId }).set(bearer(betaReviewer));
    expect(feed.body.data).toEqual([]);
  });
});

describe('repeated and conflicting decisions', () => {
  it('refuses to decide a change twice, whichever way', async () => {
    const { changeIds } = await pendingChanges();
    const [a, b, c] = changeIds;

    expect((await decide(reviewer, a, { decision: 'APPROVED' })).status).toBe(200);
    const again = await decide(reviewer, a, { decision: 'APPROVED' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_DECIDED');
    const flip = await decide(reviewer, a, { decision: 'REJECTED', comment: 'changed my mind' });
    expect(flip.status).toBe(409);
    expect(await statusOf(a)).toBe('APPROVED');
    expect(await approvalCount(a)).toBe(1);

    expect((await decide(reviewer, b, { decision: 'REJECTED', comment: 'no' })).status).toBe(200);
    expect((await decide(reviewer, b, { decision: 'APPROVED' })).status).toBe(409);
    expect(await statusOf(b)).toBe('REJECTED');
    expect(await approvalCount(b)).toBe(1);

    expect(await statusOf(c)).toBe('PENDING'); // untouched siblings
  });

  it('lets exactly one of two simultaneous decisions win', async () => {
    const { changeIds } = await pendingChanges();
    const [id] = changeIds;
    const results = await Promise.all([
      decide(reviewer, id, { decision: 'APPROVED' }),
      decide(reviewer, id, { decision: 'REJECTED', comment: 'racing' }),
      decide(reviewer, id, { decision: 'APPROVED' }),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409, 409]);
    expect(await approvalCount(id)).toBe(1);
    // The stored status matches the one decision that was recorded.
    const row = await prisma.approval.findFirstOrThrow({ where: { changeId: id } });
    expect(await statusOf(id)).toBe(row.decision);
  });
});

describe('decision history', () => {
  it('records the right reviewer and a timestamp from the moment of the decision', async () => {
    const { changeIds } = await pendingChanges();
    const before = Date.now();
    await decide(reviewer, changeIds[0], { decision: 'REJECTED', comment: 'Needs legal sign-off.' });
    const after = Date.now();

    const res = await request(app).get(`/api/changes/${changeIds[0]}/history`).set(bearer(reviewer));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('REJECTED');
    expect(res.body.data.history).toHaveLength(1);
    const [entry] = res.body.data.history;
    expect(entry.decision).toBe('REJECTED');
    expect(entry.comment).toBe('Needs legal sign-off.');
    expect(entry.reviewer).toEqual({ id: reviewerId, name: expect.any(String) });
    const at = new Date(entry.createdAt).getTime();
    expect(at).toBeGreaterThanOrEqual(before - 1000);
    expect(at).toBeLessThanOrEqual(after + 1000);
  });

  it('is empty for a pending change, and visible to the Designer but not to Marketing', async () => {
    const { changeIds } = await pendingChanges();
    const pending = await request(app).get(`/api/changes/${changeIds[0]}/history`).set(bearer(reviewer));
    expect(pending.body.data.history).toEqual([]);
    expect((await request(app).get(`/api/changes/${changeIds[0]}/history`).set(bearer(designer))).status).toBe(200);
    expect((await request(app).get(`/api/changes/${changeIds[0]}/history`).set(bearer(marketing))).status).toBe(403);
  });

  it('shows the decision to the Designer on the comparison, including the rejection reason', async () => {
    const { changeIds, comparisonId } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    await decide(reviewer, changeIds[1], { decision: 'REJECTED', comment: 'Wrong figure.' });

    const res = await request(app).get(`/api/comparisons/${comparisonId}`).set(bearer(designer));
    expect(res.status).toBe(200);
    const [facade, clubhouse, gallery] = res.body.data.changes;
    expect(facade.status).toBe('APPROVED');
    expect(facade.approvals[0].decision).toBe('APPROVED');
    expect(clubhouse.status).toBe('REJECTED');
    expect(clubhouse.approvals[0]).toMatchObject({ decision: 'REJECTED', comment: 'Wrong figure.' });
    expect(gallery.status).toBe('PENDING');
    expect(gallery.approvals).toEqual([]);
  });
});

describe('review queue', () => {
  it('lists pending changes with project, field, values, department, date and status', async () => {
    const { projectId, comparisonId } = await pendingChanges();
    const res = await request(app).get('/api/reviews').query({ projectId }).set(bearer(reviewer));
    expect(res.status).toBe(200);
    expect(res.body.data.counts).toEqual({ PENDING: 3, APPROVED: 0, REJECTED: 0 });
    const [first] = res.body.data.items;
    expect(first).toMatchObject({
      fieldName: 'Entrance facade',
      oldValue: 'limestone',
      newValue: 'terracotta',
      affectedDepartment: 'MARKETING',
      status: 'PENDING',
      comparisonId,
      oldVersion: 1,
      newVersion: 2,
      decision: null,
    });
    expect(first.project.id).toBe(projectId);
    expect(first.comparisonDate).toBeTruthy();
  });

  it('filters by status, department and date, and counts per status', async () => {
    const { projectId, changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    await decide(reviewer, changeIds[1], { decision: 'REJECTED', comment: 'no' });
    const get = (q: Record<string, string>) =>
      request(app).get('/api/reviews').query({ projectId, ...q }).set(bearer(reviewer));

    const pending = await get({});
    expect(pending.body.data.items.map((i: { fieldName: string }) => i.fieldName)).toEqual(['Sales gallery opening']);
    expect(pending.body.data.counts).toEqual({ PENDING: 1, APPROVED: 1, REJECTED: 1 });

    const approved = await get({ status: 'APPROVED' });
    expect(approved.body.data.items.map((i: { fieldName: string }) => i.fieldName)).toEqual(['Entrance facade']);
    expect(approved.body.data.items[0].decision).toMatchObject({ decision: 'APPROVED', reviewer: { id: reviewerId } });

    const rejected = await get({ status: 'REJECTED' });
    expect(rejected.body.data.items[0].decision.comment).toBe('no');

    // The fake analyzer sends the gallery date to SALES, the rest to MARKETING.
    const sales = await get({ status: 'PENDING', department: 'SALES' });
    expect(sales.body.data.items).toHaveLength(1);
    expect((await get({ status: 'PENDING', department: 'MARKETING' })).body.data.items).toHaveLength(0);

    const today = new Date().toISOString().slice(0, 10);
    expect((await get({ from: today, to: today })).body.data.items).toHaveLength(1);
    expect((await get({ to: '2000-01-01' })).body.data.items).toHaveLength(0);
    expect((await get({ from: '2999-01-01' })).body.data.items).toHaveLength(0);

    expect((await get({ status: 'DONE' })).status).toBe(400);
    expect((await get({ department: 'LEGAL' })).status).toBe(400);
    expect((await get({ from: 'yesterday' })).status).toBe(400);
    expect((await get({ projectId: 'abc' })).status).toBe(400);
  });
});

describe('approved-change feed', () => {
  it('returns only approved changes, never pending or rejected ones', async () => {
    const { projectId, changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED', comment: 'ok' });
    await decide(reviewer, changeIds[1], { decision: 'REJECTED', comment: 'no' });
    // changeIds[2] stays PENDING

    for (const token of [reviewer, marketing, designer]) {
      const res = await request(app).get('/api/changes/approved').query({ projectId }).set(bearer(token));
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({
        id: changeIds[0],
        fieldName: 'Entrance facade',
        oldValue: 'limestone',
        newValue: 'terracotta',
        reviewerComment: 'ok',
        approvedBy: { id: reviewerId },
        project: { id: projectId },
      });
      expect(res.body.data[0].approvedAt).toBeTruthy();
    }
  });

  it('cannot be tricked into returning other statuses through the query string', async () => {
    const { projectId, changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[1], { decision: 'REJECTED', comment: 'no' });

    const res = await request(app)
      .get('/api/changes/approved')
      .query({ projectId, status: 'REJECTED' })
      .set(bearer(marketing));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it('filters by department and approval date, and requires a login', async () => {
    const { projectId, changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    await decide(reviewer, changeIds[2], { decision: 'APPROVED' });
    const get = (q: Record<string, string>) =>
      request(app).get('/api/changes/approved').query({ projectId, ...q }).set(bearer(marketing));

    expect((await get({})).body.data).toHaveLength(2);
    const sales = await get({ department: 'SALES' });
    expect(sales.body.data.map((c: { fieldName: string }) => c.fieldName)).toEqual(['Sales gallery opening']);
    expect((await get({ from: '2999-01-01' })).body.data).toEqual([]);
    expect((await get({ department: 'LEGAL' })).status).toBe(400);
    expect((await request(app).get('/api/changes/approved')).status).toBe(401);
  });
});

describe('database guarantees behind the workflow', () => {
  it('allows only one approval row per change', async () => {
    const { changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    await expect(
      prisma.approval.create({ data: { organisationId: alphaOrgId, changeId: changeIds[0], reviewerId, decision: 'REJECTED', comment: 'dup' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it("rejects an approval recorded under a different organisation than the change's", async () => {
    const { changeIds } = await pendingChanges();
    await expect(
      prisma.approval.create({ data: { organisationId: betaOrgId, changeId: changeIds[0], reviewerId, decision: 'APPROVED' } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    expect(await approvalCount(changeIds[0])).toBe(0);
  });
});
