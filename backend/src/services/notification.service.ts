import { Prisma, type Department, type Role } from '@prisma/client';
import { z } from 'zod';
import { notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';

// Which user roles care about a change that affects each department.
//
// Users have a role but no department of their own, so this map is the one place
// that decides who is "relevant". The Marketing role covers both Marketing and
// Sales, as in the brief ("Marketing and Sales need to understand what changed").
// Operations and "unclear" changes have no matching role in this product yet, so
// nobody is notified; the change still appears in the approved-change feed.
export const DEPARTMENT_ROLES: Record<Department, Role[]> = {
  MARKETING: ['MARKETING'],
  SALES: ['MARKETING'],
  OPERATIONS: [],
  UNKNOWN: [],
};

type Tx = Prisma.TransactionClient;

// Called inside the decision transaction, right after a change is approved.
// Recipients are looked up by the change's own organisation, so another
// organisation's users can never be picked. createMany + skipDuplicates against
// the unique (userId, changeId) makes this safe to repeat or race.
export async function notifyApproval(
  tx: Tx,
  change: { id: string; organisationId: string; affectedDepartment: Department; fieldName: string; oldValue: string | null; newValue: string | null; projectName: string },
) {
  const roles = DEPARTMENT_ROLES[change.affectedDepartment];
  if (roles.length === 0) return 0;

  const recipients = await tx.user.findMany({
    where: { organisationId: change.organisationId, role: { in: roles }, isActive: true },
    select: { id: true },
  });
  if (recipients.length === 0) return 0;

  const message = `${change.projectName}: ${change.fieldName} changed from ${change.oldValue ?? 'not set'} to ${change.newValue ?? 'removed'}.`;
  const created = await tx.notification.createMany({
    data: recipients.map((r) => ({ organisationId: change.organisationId, userId: r.id, changeId: change.id, message })),
    skipDuplicates: true,
  });
  return created.count;
}

// Tells the designer who started a comparison how the reviewer decided it.
// One notification per decision, not one per change: it is anchored to the first
// change of the comparison (notifications need a change to point at), and the
// unique (userId, changeId) makes it safe to repeat. The designer is looked up in
// the comparison's own organisation, so the recipient can never be a stranger.
export async function notifyDecision(
  tx: Tx,
  d: {
    organisationId: string;
    designerId: string;
    anchorChangeId: string;
    projectName: string;
    oldVersion: number;
    newVersion: number;
    decision: 'APPROVED' | 'REJECTED';
    reviewerName: string;
    comment?: string;
    changeCount: number;
  },
) {
  const designer = await tx.user.findFirst({
    where: { id: d.designerId, organisationId: d.organisationId, isActive: true },
    select: { id: true },
  });
  if (!designer) return 0;

  const verb = d.decision === 'APPROVED' ? 'approved' : 'rejected';
  const changes = `${d.changeCount} ${d.changeCount === 1 ? 'change' : 'changes'}`;
  const reason = d.decision === 'REJECTED' && d.comment ? ` Reason: ${d.comment}` : '';
  const message = `${d.projectName}: your update v${d.oldVersion} → v${d.newVersion} (${changes}) was ${verb} by ${d.reviewerName}.${reason}`;
  const created = await tx.notification.createMany({
    data: [{ organisationId: d.organisationId, userId: designer.id, changeId: d.anchorChangeId, message }],
    skipDuplicates: true,
  });
  return created.count;
}

// ---------------------------------------------------------------------------
// Reading and marking as read. Everything is scoped to the signed-in user AND
// their organisation, taken from the session. Someone else's notification is
// reported as "not found", the same as a missing one.
// ---------------------------------------------------------------------------

export const notificationQuerySchema = z.object({
  unread: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

const select = {
  id: true,
  message: true,
  readAt: true,
  createdAt: true,
  change: {
    select: {
      id: true,
      fieldName: true,
      affectedDepartment: true,
      comparison: { select: { project: { select: { id: true, name: true } } } },
    },
  },
} satisfies Prisma.NotificationSelect;

type Row = Prisma.NotificationGetPayload<{ select: typeof select }>;

function toDto(n: Row) {
  return {
    id: n.id,
    message: n.message,
    isRead: n.readAt !== null,
    readAt: n.readAt,
    createdAt: n.createdAt,
    change: {
      id: n.change.id,
      fieldName: n.change.fieldName,
      affectedDepartment: n.change.affectedDepartment,
      project: n.change.comparison.project,
    },
  };
}

export async function listNotifications(auth: { organisationId: string; userId: string }, rawQuery: unknown) {
  const q = notificationQuerySchema.parse(rawQuery);
  const mine = { organisationId: auth.organisationId, userId: auth.userId };
  const [rows, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { ...mine, ...(q.unread === 'true' && { readAt: null }) },
      select,
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    }),
    prisma.notification.count({ where: { ...mine, readAt: null } }),
  ]);
  return { items: rows.map(toDto), unreadCount };
}

export async function markRead(auth: { organisationId: string; userId: string }, id: string) {
  const mine = { id, organisationId: auth.organisationId, userId: auth.userId };
  const existing = await prisma.notification.findFirst({ where: mine, select: { id: true } });
  if (!existing) throw notFound('Notification not found');
  // Only sets readAt if it is still empty, so marking twice keeps the first time.
  await prisma.notification.updateMany({ where: { ...mine, readAt: null }, data: { readAt: new Date() } });
  const row = await prisma.notification.findFirstOrThrow({ where: mine, select });
  return toDto(row);
}

export async function markAllRead(auth: { organisationId: string; userId: string }) {
  const res = await prisma.notification.updateMany({
    where: { organisationId: auth.organisationId, userId: auth.userId, readAt: null },
    data: { readAt: new Date() },
  });
  return { updated: res.count };
}
