import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { setChangeAnalyzer } from '../src/services/ai';
import { notifyApproval } from '../src/services/notification.service';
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
let betaMarketingId: string;
let alphaOrgId: string;
let betaOrgId: string;

// Three PENDING changes: facade (MARKETING), clubhouse (MARKETING), gallery (SALES).
async function pendingChanges() {
  const projectId = await createProject(designer, `Notif ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  projectIds.push(projectId);
  const oldDocumentId = await uploadText(designer, projectId, 'v1.txt', CEDAR_V1);
  const newDocumentId = await uploadText(designer, projectId, 'v2.txt', CEDAR_V2);
  const res = await request(app).post(`/api/projects/${projectId}/compare`).set(bearer(designer)).send({ oldDocumentId, newDocumentId });
  if (res.status !== 201) throw new Error(`compare failed: ${res.status}`);
  return { projectId, changeIds: res.body.data.changes.map((c: { id: string }) => c.id) as string[] };
}

const decide = (token: string, id: string, body: unknown) =>
  request(app).patch(`/api/changes/${id}/decision`).set(bearer(token)).send(body as object);
const notifs = (changeId: string) => prisma.notification.findMany({ where: { changeId } });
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
  it('notifies the Alpha marketing user when a Marketing change is approved', async () => {
    const { projectId, changeIds } = await pendingChanges();
    expect((await decide(reviewer, changeIds[0], { decision: 'APPROVED' })).status).toBe(200);

    const rows = await notifs(changeIds[0]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: alphaMarketingId, organisationId: alphaOrgId, readAt: null });
    expect(rows[0].message).toContain('Entrance facade');
    expect(rows[0].message).toContain('limestone');
    expect(rows[0].message).toContain('terracotta');

    const res = await inbox(marketing);
    expect(res.status).toBe(200);
    const mine = res.body.data.items.find((n: { change: { id: string } }) => n.change.id === changeIds[0]);
    expect(mine).toMatchObject({ isRead: false, change: { fieldName: 'Entrance facade', project: { id: projectId } } });
    expect(res.body.data.unreadCount).toBeGreaterThanOrEqual(1);
  });

  it('also notifies Marketing about a Sales change, because the Marketing role covers Sales', async () => {
    const { changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[2], { decision: 'APPROVED' });
    expect((await notifs(changeIds[2])).map((n) => n.userId)).toEqual([alphaMarketingId]);
  });

  it('notifies nobody for a rejection', async () => {
    const { changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'REJECTED', comment: 'Not confirmed.' });
    expect(await notifs(changeIds[0])).toEqual([]);
  });

  it('notifies nobody when the department has no matching role (the change stays in the feed)', async () => {
    const { projectId, changeIds } = await pendingChanges();
    await prisma.change.update({ where: { id: changeIds[1] }, data: { affectedDepartment: 'OPERATIONS' } });
    await decide(reviewer, changeIds[1], { decision: 'APPROVED' });
    expect(await notifs(changeIds[1])).toEqual([]);
    const feed = await request(app).get('/api/changes/approved').query({ projectId }).set(bearer(marketing));
    expect(feed.body.data.map((c: { id: string }) => c.id)).toEqual([changeIds[1]]);
  });

  it('never notifies other organisations, nor the reviewer or designer', async () => {
    const { changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    expect(await prisma.notification.count({ where: { changeId: changeIds[0], userId: betaMarketingId } })).toBe(0);
    expect(await prisma.notification.count({ where: { changeId: changeIds[0], organisationId: betaOrgId } })).toBe(0);
    expect((await notifs(changeIds[0])).every((n) => n.userId === alphaMarketingId)).toBe(true);
  });

  it('is idempotent: repeating the notification step, or the approval, never duplicates', async () => {
    const { changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    expect((await decide(reviewer, changeIds[0], { decision: 'APPROVED' })).status).toBe(409); // retried request

    const change = await prisma.change.findUniqueOrThrow({
      where: { id: changeIds[0] },
      include: { comparison: { include: { project: true } } },
    });
    const again = await prisma.$transaction((tx) =>
      notifyApproval(tx, { ...change, projectName: change.comparison.project.name }),
    );
    expect(again).toBe(0); // skipDuplicates: nothing new
    expect(await notifs(changeIds[0])).toHaveLength(1);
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

describe('reading and marking notifications as read', () => {
  it('lists only your own notifications, newest first, with an unread count', async () => {
    const { changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    await decide(reviewer, changeIds[2], { decision: 'APPROVED' });

    const res = await inbox(marketing, { limit: '2' });
    expect(res.body.data.items).toHaveLength(2);
    expect(res.body.data.items.map((n: { change: { id: string } }) => n.change.id)).toEqual([changeIds[2], changeIds[0]]);
    // Reviewer, Designer and Beta users have none of these.
    for (const token of [reviewer, designer, betaReviewer, betaMarketing]) {
      const other = await inbox(token);
      expect(other.status).toBe(200);
      expect(other.body.data.items.some((n: { change: { id: string } }) => changeIds.includes(n.change.id))).toBe(false);
    }
    expect((await inbox(marketing, { limit: '0' })).status).toBe(400);
    expect((await inbox(marketing, { unread: 'maybe' })).status).toBe(400);
    expect((await request(app).get('/api/notifications')).status).toBe(401);
  });

  it('marks one notification as read, keeps the first read time, and filters unread', async () => {
    const { changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    const id = (await notifs(changeIds[0]))[0].id;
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
    const { changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    const id = (await notifs(changeIds[0]))[0].id;

    for (const token of [betaMarketing, betaReviewer, reviewer, designer]) {
      expect((await request(app).patch(`/api/notifications/${id}/read`).set(bearer(token))).status).toBe(404);
    }
    expect((await request(app).patch('/api/notifications/not-a-uuid/read').set(bearer(marketing))).status).toBe(404);
    expect((await request(app).patch(`/api/notifications/${id}/read`)).status).toBe(401);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id } })).readAt).toBeNull();
  });

  it('marks all of your notifications as read without touching anyone else', async () => {
    const { changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    await decide(reviewer, changeIds[2], { decision: 'APPROVED' });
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
  it('returns only approved changes of the organisation, never pending or rejected, and filters by type', async () => {
    const { projectId, changeIds } = await pendingChanges();
    await decide(reviewer, changeIds[0], { decision: 'APPROVED' });
    await decide(reviewer, changeIds[1], { decision: 'REJECTED', comment: 'no' });
    const get = (token: string, q: Record<string, string> = {}) =>
      request(app).get('/api/changes/approved').query({ projectId, ...q }).set(bearer(token));

    expect((await get(marketing)).body.data.map((c: { id: string }) => c.id)).toEqual([changeIds[0]]);
    expect((await get(marketing, { changeType: 'CHANGED' })).body.data).toHaveLength(1);
    expect((await get(marketing, { changeType: 'ADDED' })).body.data).toEqual([]);
    expect((await get(marketing, { changeType: 'bogus' })).status).toBe(400);
    expect((await get(betaMarketing)).body.data).toEqual([]);
    expect((await get(betaReviewer)).body.data).toEqual([]);
  });

  it('keeps Marketing out of every write: no decisions, no uploads, no comparisons', async () => {
    const { projectId, changeIds } = await pendingChanges();
    expect((await decide(marketing, changeIds[0], { decision: 'APPROVED' })).status).toBe(403);
    expect((await request(app).post(`/api/projects/${projectId}/documents`).set(bearer(marketing)).attach('file', Buffer.from('A: b.'), { filename: 'x.txt', contentType: 'text/plain' })).status).toBe(403);
    expect((await request(app).post(`/api/projects/${projectId}/compare`).set(bearer(marketing)).send({})).status).toBe(403);
    expect((await request(app).get('/api/reviews').set(bearer(marketing))).status).toBe(403);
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
