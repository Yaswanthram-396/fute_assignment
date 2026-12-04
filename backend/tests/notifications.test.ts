import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { setChangeAnalyzer } from '../src/services/ai';
import { notifyApproval, notifyDecision } from '../src/services/notification.service';
import {
  accounts, app, bearer, CEDAR_V1, CEDAR_V2, createProject, deleteProjects, ensureUser, FakeAnalyzer, loginAs, uploadText,
} from './helpers';

// Real API and database, fake analyzer. The fake maps "Sales gallery opening" to
// SALES and the other fields to MARKETING.

const BETA_MARKETING = 'tmp-notif-marketing@beta.test';
const projectIds: string[] = [];
let designer: string;
let reviewer: string;
let marketing: string;
let betaReviewer: string;
let betaMarketing: string;
let alphaMarketingId: string;
let designerId: string;
let reviewerUserId: string;
let betaMarketingId: string;
let alphaOrgId: string;
let betaOrgId: string;

// One update with three PENDING changes: facade (MARKETING), clubhouse (MARKETING), gallery (SALES).
async function pendingChanges() {
  const projectId = await createProject(designer, `Notif ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  projectIds.push(projectId);
  const oldDocumentId = await uploadText(designer, projectId, 'v1.txt', CEDAR_V1);
  const newDocumentId = await uploadText(designer, projectId, 'v2.txt', CEDAR_V2);
  const res = await request(app).post(`/api/projects/${projectId}/compare`).set(bearer(designer)).send({ oldDocumentId, newDocumentId });
  if (res.status !== 201) throw new Error(`compare failed: ${res.status}`);
  return { projectId, comparisonId: res.body.data.id as string, changeIds: res.body.data.changes.map((c: { id: string }) => c.id) as string[] };
}

// Decisions are made on the whole update (comparison).
const decide = (token: string, comparisonId: string, body: unknown) =>
  request(app).patch(`/api/reviews/${comparisonId}/decision`).set(bearer(token)).send(body as object);
const notifs = (changeId: string) => prisma.notification.findMany({ where: { changeId } });
const marketingNotifs = (changeId: string) => prisma.notification.findMany({ where: { changeId, userId: alphaMarketingId } });
const designerNotifs = (comparisonId: string) => prisma.notification.findMany({ where: { userId: designerId, change: { comparisonId } } });
const inbox = (token: string, q: Record<string, string> = {}) => request(app).get('/api/notifications').query(q).set(bearer(token));

beforeAll(async () => {
  setChangeAnalyzer(new FakeAnalyzer());
  await ensureUser(BETA_MARKETING, 'MARKETING', 'beta');
  [designer, reviewer, marketing, betaReviewer, betaMarketing] = await Promise.all([
    loginAs(accounts.alphaDesigner.email),
    loginAs(accounts.alphaReviewer.email),
    loginAs(accounts.alphaMarketing.email),
    loginAs(accounts.betaReviewer.email),
    loginAs(BETA_MARKETING),
  ]);
  alphaMarketingId = (await prisma.user.findUniqueOrThrow({ where: { email: accounts.alphaMarketing.email } })).id;
  designerId = (await prisma.user.findUniqueOrThrow({ where: { email: accounts.alphaDesigner.email } })).id;
  reviewerUserId = (await prisma.user.findUniqueOrThrow({ where: { email: accounts.alphaReviewer.email } })).id;
  betaMarketingId = (await prisma.user.findUniqueOrThrow({ where: { email: BETA_MARKETING } })).id;
  alphaOrgId = (await prisma.organisation.findUniqueOrThrow({ where: { slug: 'alpha' } })).id;
  betaOrgId = (await prisma.organisation.findUniqueOrThrow({ where: { slug: 'beta' } })).id;
});

afterEach(() => setChangeAnalyzer(new FakeAnalyzer()));

afterAll(async () => {
  setChangeAnalyzer(undefined);
  await deleteProjects(projectIds);
  await prisma.notification.deleteMany({ where: { userId: betaMarketingId } });
  await prisma.user.deleteMany({ where: { email: BETA_MARKETING } });
  await prisma.$disconnect();
});

describe('creating notifications on approval', () => {
  it('notifies the Alpha marketing user about every approved change, including Sales ones', async () => {
    const { projectId, comparisonId, changeIds } = await pendingChanges();
    expect((await decide(reviewer, comparisonId, { decision: 'APPROVED' })).status).toBe(200);

    // Marketing's role covers both the Marketing and the Sales department.
    for (const id of changeIds) expect(await marketingNotifs(id)).toHaveLength(1);
    const [facade] = await marketingNotifs(changeIds[0]);
    expect(facade).toMatchObject({ userId: alphaMarketingId, organisationId: alphaOrgId, readAt: null });
    expect(facade.message).toContain('Entrance facade');
    expect(facade.message).toContain('limestone');
    expect(facade.message).toContain('terracotta');

    const res = await inbox(marketing);
    expect(res.status).toBe(200);
    const mine = res.body.data.items.find((n: { change: { id: string } }) => n.change.id === changeIds[0]);
    expect(mine).toMatchObject({ isRead: false, change: { fieldName: 'Entrance facade', project: { id: projectId } } });
    expect(res.body.data.unreadCount).toBeGreaterThanOrEqual(3);
  });

  it('notifies nobody in Marketing for a rejection', async () => {
    const { comparisonId, changeIds } = await pendingChanges();
    await decide(reviewer, comparisonId, { decision: 'REJECTED', comment: 'Not confirmed.' });
    for (const id of changeIds) expect(await marketingNotifs(id)).toEqual([]);
  });

  it('notifies nobody when the department has no matching role (the change stays in the feed)', async () => {
    const { projectId, comparisonId, changeIds } = await pendingChanges();
    await prisma.change.update({ where: { id: changeIds[1] }, data: { affectedDepartment: 'OPERATIONS' } });
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    expect(await marketingNotifs(changeIds[1])).toEqual([]);
    expect(await marketingNotifs(changeIds[0])).toHaveLength(1);
    const feed = await request(app).get('/api/changes/approved').query({ projectId }).set(bearer(marketing));
    expect(feed.body.data.map((c: { id: string }) => c.id)).toContain(changeIds[1]);
  });

  it('never notifies other organisations, nor the reviewer', async () => {
    const { comparisonId, changeIds } = await pendingChanges();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    const all = await prisma.notification.findMany({ where: { change: { comparisonId } } });
    expect(all.every((n) => n.organisationId === alphaOrgId)).toBe(true);
    expect(all.some((n) => n.userId === betaMarketingId || n.userId === reviewerUserId)).toBe(false);
    expect(await prisma.notification.count({ where: { changeId: { in: changeIds }, organisationId: betaOrgId } })).toBe(0);
  });

  it('is idempotent: repeating the notification step, or the approval, never duplicates', async () => {
    const { comparisonId, changeIds } = await pendingChanges();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    expect((await decide(reviewer, comparisonId, { decision: 'APPROVED' })).status).toBe(409); // retried request

    const change = await prisma.change.findUniqueOrThrow({
      where: { id: changeIds[0] },
      include: { comparison: { include: { project: true } } },
    });
    const again = await prisma.$transaction((tx) =>
      notifyApproval(tx, { ...change, projectName: change.comparison.project.name }),
    );
    expect(again).toBe(0); // skipDuplicates: nothing new
    expect(await marketingNotifs(changeIds[0])).toHaveLength(1);
    await expect(
      prisma.notification.create({ data: { organisationId: alphaOrgId, userId: alphaMarketingId, changeId: changeIds[0], message: 'dup' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects a notification addressed across organisations at the database level', async () => {
    const { changeIds } = await pendingChanges();
    await expect(
      prisma.notification.create({ data: { organisationId: alphaOrgId, userId: betaMarketingId, changeId: changeIds[0], message: 'x' } }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });
});

describe('telling the designer how the reviewer decided', () => {
  it('sends the designer one notification when the update is approved', async () => {
    const { projectId, comparisonId } = await pendingChanges();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });

    const rows = await designerNotifs(comparisonId);
    expect(rows).toHaveLength(1); // one per decision, not one per change
    expect(rows[0]).toMatchObject({ userId: designerId, organisationId: alphaOrgId, readAt: null });
    expect(rows[0].message).toContain('v1 → v2');
    expect(rows[0].message).toContain('3 changes');
    expect(rows[0].message).toContain('was approved by');

    const res = await inbox(designer);
    expect(res.status).toBe(200);
    expect(res.body.data.items.find((n: { id: string }) => n.id === rows[0].id)).toMatchObject({
      isRead: false,
      change: { project: { id: projectId } },
    });
    expect(res.body.data.unreadCount).toBeGreaterThanOrEqual(1);
  });

  it('sends the designer one notification when the update is rejected, with the reason', async () => {
    const { comparisonId } = await pendingChanges();
    await decide(reviewer, comparisonId, { decision: 'REJECTED', comment: 'Clubhouse area not confirmed.' });

    const rows = await designerNotifs(comparisonId);
    expect(rows).toHaveLength(1);
    expect(rows[0].message).toContain('was rejected by');
    expect(rows[0].message).toContain('Reason: Clubhouse area not confirmed.');
  });

  it('lets the designer mark it read, and nobody else can see or read it', async () => {
    const { comparisonId } = await pendingChanges();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    const [row] = await designerNotifs(comparisonId);

    for (const token of [marketing, reviewer, betaReviewer, betaMarketing]) {
      expect((await request(app).patch(`/api/notifications/${row.id}/read`).set(bearer(token))).status).toBe(404);
      const other = await inbox(token);
      expect(other.body.data.items.some((n: { id: string }) => n.id === row.id)).toBe(false);
    }
    const ok = await request(app).patch(`/api/notifications/${row.id}/read`).set(bearer(designer));
    expect(ok.status).toBe(200);
    expect(ok.body.data.isRead).toBe(true);
  });

  it('does nothing if the update is not decided, and is idempotent when repeated', async () => {
    const { comparisonId, changeIds } = await pendingChanges();
    expect(await designerNotifs(comparisonId)).toEqual([]);
    expect((await decide(designer, comparisonId, { decision: 'APPROVED' })).status).toBe(403);
    expect(await designerNotifs(comparisonId)).toEqual([]);

    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    const again = await prisma.$transaction((tx) =>
      notifyDecision(tx, {
        organisationId: alphaOrgId,
        designerId,
        anchorChangeId: changeIds[0],
        projectName: 'x',
        oldVersion: 1,
        newVersion: 2,
        decision: 'APPROVED',
        reviewerName: 'x',
        changeCount: 3,
      }),
    );
    expect(again).toBe(0);
    expect(await designerNotifs(comparisonId)).toHaveLength(1);
  });

  it('never addresses a designer from another organisation', async () => {
    const { comparisonId, changeIds } = await pendingChanges();
    const created = await prisma.$transaction((tx) =>
      notifyDecision(tx, {
        organisationId: betaOrgId, // wrong organisation for this designer
        designerId,
        anchorChangeId: changeIds[0],
        projectName: 'x',
        oldVersion: 1,
        newVersion: 2,
        decision: 'APPROVED',
        reviewerName: 'x',
        changeCount: 1,
      }),
    );
    expect(created).toBe(0); // the designer is looked up inside the given organisation
    expect(await designerNotifs(comparisonId)).toEqual([]);
  });
});

describe('reading and marking notifications as read', () => {
  it('lists only your own notifications, newest first, with an unread count', async () => {
    const first = await pendingChanges();
    await decide(reviewer, first.comparisonId, { decision: 'APPROVED' });
    await new Promise((r) => setTimeout(r, 20)); // a later transaction, so a later timestamp
    const second = await pendingChanges();
    await decide(reviewer, second.comparisonId, { decision: 'APPROVED' });

    const res = await inbox(marketing, { limit: '3' });
    expect(res.body.data.items).toHaveLength(3);
    // Newest first: the three most recent all belong to the second update.
    expect(res.body.data.items.every((n: { change: { id: string } }) => second.changeIds.includes(n.change.id))).toBe(true);
    // Reviewer and Beta users have none of these; the designer only has their own.
    for (const token of [reviewer, betaReviewer, betaMarketing]) {
      const other = await inbox(token);
      expect(other.status).toBe(200);
      expect(other.body.data.items.some((n: { change: { id: string } }) => second.changeIds.includes(n.change.id))).toBe(false);
    }
    const mine = await inbox(designer);
    expect(mine.body.data.items.every((n: { message: string }) => n.message.includes('your update'))).toBe(true);
    expect((await inbox(marketing, { limit: '0' })).status).toBe(400);
    expect((await inbox(marketing, { unread: 'maybe' })).status).toBe(400);
    expect((await request(app).get('/api/notifications')).status).toBe(401);
  });

  it('marks one notification as read, keeps the first read time, and filters unread', async () => {
    const { comparisonId, changeIds } = await pendingChanges();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    const id = (await marketingNotifs(changeIds[0]))[0].id;
    const before = (await inbox(marketing, { unread: 'true' })).body.data;

    const first = await request(app).patch(`/api/notifications/${id}/read`).set(bearer(marketing));
    expect(first.status).toBe(200);
    expect(first.body.data.isRead).toBe(true);
    const second = await request(app).patch(`/api/notifications/${id}/read`).set(bearer(marketing));
    expect(second.status).toBe(200);
    expect(second.body.data.readAt).toBe(first.body.data.readAt);

    const after = (await inbox(marketing, { unread: 'true' })).body.data;
    expect(after.unreadCount).toBe(before.unreadCount - 1);
    expect(after.items.some((n: { id: string }) => n.id === id)).toBe(false);
  });

  it("returns 404 for someone else's notification, and for a bad id, without changing it", async () => {
    const { comparisonId, changeIds } = await pendingChanges();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    const id = (await marketingNotifs(changeIds[0]))[0].id;

    for (const token of [betaMarketing, betaReviewer, reviewer, designer]) {
      expect((await request(app).patch(`/api/notifications/${id}/read`).set(bearer(token))).status).toBe(404);
    }
    expect((await request(app).patch('/api/notifications/not-a-uuid/read').set(bearer(marketing))).status).toBe(404);
    expect((await request(app).patch(`/api/notifications/${id}/read`)).status).toBe(401);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id } })).readAt).toBeNull();
  });

  it('marks all of your notifications as read without touching anyone else', async () => {
    const { comparisonId } = await pendingChanges();
    await decide(reviewer, comparisonId, { decision: 'APPROVED' });
    // Someone else pressing "mark all read" must not touch Marketing's notifications.
    for (const token of [reviewer, betaMarketing]) {
      const other = await request(app).patch('/api/notifications/read-all').set(bearer(token));
      expect(other.body.data.updated).toBe(0);
    }
    expect(await prisma.notification.count({ where: { userId: alphaMarketingId, readAt: null } })).toBeGreaterThanOrEqual(2);

    const res = await request(app).patch('/api/notifications/read-all').set(bearer(marketing));
    expect(res.status).toBe(200);
    expect(res.body.data.updated).toBeGreaterThanOrEqual(2);
    expect((await inbox(marketing)).body.data.unreadCount).toBe(0);
    expect(await prisma.notification.count({ where: { userId: alphaMarketingId, readAt: null } })).toBe(0);
    expect(await prisma.notification.count({ where: { organisationId: betaOrgId, readAt: { not: null } } })).toBe(0);
    expect((await request(app).patch('/api/notifications/read-all')).status).toBe(401);
  });
});

describe('approved-change feed for Marketing', () => {
  it('returns only approved changes of the organisation, never pending or rejected ones, and filters by type', async () => {
    const approved = await pendingChanges();
    const rejected = await pendingChanges();
    const pending = await pendingChanges();
    await decide(reviewer, approved.comparisonId, { decision: 'APPROVED' });
    await decide(reviewer, rejected.comparisonId, { decision: 'REJECTED', comment: 'no' });
    const get = (token: string, projectId: string, q: Record<string, string> = {}) =>
      request(app).get('/api/changes/approved').query({ projectId, ...q }).set(bearer(token));

    expect((await get(marketing, approved.projectId)).body.data.map((c: { id: string }) => c.id).sort()).toEqual([...approved.changeIds].sort());
    expect((await get(marketing, rejected.projectId)).body.data).toEqual([]);
    expect((await get(marketing, pending.projectId)).body.data).toEqual([]);
    expect((await get(marketing, approved.projectId, { changeType: 'CHANGED' })).body.data).toHaveLength(3);
    expect((await get(marketing, approved.projectId, { changeType: 'ADDED' })).body.data).toEqual([]);
    expect((await get(marketing, approved.projectId, { changeType: 'bogus' })).status).toBe(400);
    expect((await get(betaMarketing, approved.projectId)).body.data).toEqual([]);
    expect((await get(betaReviewer, approved.projectId)).body.data).toEqual([]);
  });

  it('keeps Marketing out of every write: no decisions, no uploads, no comparisons, no removals', async () => {
    const { projectId, comparisonId } = await pendingChanges();
    expect((await decide(marketing, comparisonId, { decision: 'APPROVED' })).status).toBe(403);
    expect((await request(app).post(`/api/projects/${projectId}/documents`).set(bearer(marketing)).attach('file', Buffer.from('A: b.'), { filename: 'x.txt', contentType: 'text/plain' })).status).toBe(403);
    expect((await request(app).post(`/api/projects/${projectId}/compare`).set(bearer(marketing)).send({})).status).toBe(403);
    expect((await request(app).get('/api/reviews').set(bearer(marketing))).status).toBe(403);
    const doc = await prisma.document.findFirstOrThrow({ where: { projectId } });
    expect((await request(app).delete(`/api/documents/${doc.id}`).set(bearer(marketing))).status).toBe(403);
    expect(await prisma.document.count({ where: { id: doc.id } })).toBe(1);
  });
});

describe('Designer overview data and project list', () => {
  it('reports real recent uploads and change counts for the organisation only', async () => {
    const { projectId } = await pendingChanges();
    const res = await request(app).get('/api/dashboard/designer').set(bearer(designer));
    expect(res.status).toBe(200);
    const a = res.body.data.activity;
    expect(a.projectCount).toBeGreaterThanOrEqual(1);
    expect(a.changeCounts.PENDING).toBeGreaterThanOrEqual(3);
    expect(a.recentDocuments[0]).toMatchObject({ projectId, versionNumber: 2, fileName: 'v2.txt', uploadedBy: expect.any(String) });
    expect(a.recentDocuments.length).toBeLessThanOrEqual(5);
    expect((await request(app).get('/api/dashboard/designer').set(bearer(marketing))).status).toBe(403);
  });

  it('reports the project review status: none, pending, approved, rejected', async () => {
    const status = async (id: string) => (await request(app).get(`/api/projects/${id}`).set(bearer(designer))).body.data.reviewStatus;
    const empty = await createProject(designer, `Status ${Date.now()}`);
    projectIds.push(empty);
    expect(await status(empty)).toBeNull(); // not compared yet

    const a = await pendingChanges();
    expect(await status(a.projectId)).toBe('PENDING');
    await decide(reviewer, a.comparisonId, { decision: 'APPROVED' });
    expect(await status(a.projectId)).toBe('APPROVED');

    const b = await pendingChanges();
    await decide(reviewer, b.comparisonId, { decision: 'REJECTED', comment: 'no' });
    expect(await status(b.projectId)).toBe('REJECTED');

    const list = await request(app).get('/api/projects').set(bearer(designer));
    const find = (id: string) => list.body.data.find((p: { id: string }) => p.id === id);
    expect(find(a.projectId).reviewStatus).toBe('APPROVED');
    expect(find(b.projectId).reviewStatus).toBe('REJECTED');
    expect(find(empty).reviewStatus).toBeNull();
  });

  it('adds latest version and last-updated to each project', async () => {
    const { projectId } = await pendingChanges();
    const res = await request(app).get(`/api/projects/${projectId}`).set(bearer(designer));
    expect(res.body.data).toMatchObject({ documentCount: 2, latestVersion: 2 });
    expect(new Date(res.body.data.lastUpdated).getTime()).toBeGreaterThan(new Date(res.body.data.createdAt).getTime() - 1);
    const empty = await createProject(designer, `Empty ${Date.now()}`);
    projectIds.push(empty);
    const e = await request(app).get(`/api/projects/${empty}`).set(bearer(designer));
    expect(e.body.data).toMatchObject({ documentCount: 0, latestVersion: null });
  });
});
