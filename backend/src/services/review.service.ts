import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError, forbidden, notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { DEPARTMENTS } from './ai/types';
import { notifyApproval, notifyDecision } from './notification.service';
import { rollupStatus } from './reviewStatus';

// ---------------------------------------------------------------------------
// Input schemas
// ---------------------------------------------------------------------------

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const reviewFilterSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING'),
  projectId: z.uuid().optional(),
  department: z.enum(DEPARTMENTS).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
});

export const approvedFilterSchema = reviewFilterSchema
  .omit({ status: true })
  .extend({ changeType: z.enum(['CHANGED', 'ADDED', 'REMOVED']).optional() });

// The only things a client may send. Reviewer and organisation always come from
// the authenticated session; any extra field in the body is dropped by zod.
export const decisionSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    comment: z
      .string()
      .trim()
      .max(1000, 'Comment must be 1000 characters or fewer')
      .optional()
      .transform((v) => (v ? v : undefined)),
  })
  .superRefine((v, ctx) => {
    if (v.decision === 'REJECTED' && !v.comment) {
      ctx.addIssue({ code: 'custom', path: ['comment'], message: 'A comment is required when rejecting an update' });
    }
  });

// Dates are interpreted as UTC days. `to` is inclusive of the whole day.
const startOfDay = (d: string) => new Date(`${d}T00:00:00.000Z`);
const endOfDay = (d: string) => new Date(`${d}T23:59:59.999Z`);
const dateRange = (from?: string, to?: string) =>
  from || to ? { ...(from && { gte: startOfDay(from) }), ...(to && { lte: endOfDay(to) }) } : undefined;

// ---------------------------------------------------------------------------
// Selects and mappers
//
// A reviewer works on a whole comparison (one project update), never on a
// single change, so these describe that unit.
// ---------------------------------------------------------------------------

const decisionSelect = {
  id: true,
  decision: true,
  comment: true,
  createdAt: true,
  reviewer: { select: { id: true, name: true } },
} as const;

const reviewChangeSelect = {
  id: true,
  fieldName: true,
  changeType: true,
  oldValue: true,
  newValue: true,
  oldEvidence: true,
  newEvidence: true,
  affectedDepartment: true,
  businessImpact: true,
  suggestedAction: true,
  impactInferred: true,
  confidence: true,
  uncertaintyNote: true,
  status: true,
  createdAt: true,
  approvals: { select: decisionSelect, take: 1 },
} satisfies Prisma.ChangeSelect;

const listSelect = {
  id: true,
  createdAt: true,
  createdBy: { select: { id: true, name: true } },
  project: { select: { id: true, name: true } },
  oldDocument: { select: { versionNumber: true } },
  newDocument: { select: { versionNumber: true } },
  changes: { select: { status: true, affectedDepartment: true, approvals: { select: decisionSelect, take: 1 } } },
} satisfies Prisma.ComparisonSelect;

type ListRow = Prisma.ComparisonGetPayload<{ select: typeof listSelect }>;

function toListItem(row: ListRow) {
  const { changes, oldDocument, newDocument, ...cmp } = row;
  return {
    ...cmp,
    oldVersion: oldDocument.versionNumber,
    newVersion: newDocument.versionNumber,
    changeCount: changes.length,
    departments: [...new Set(changes.map((c) => c.affectedDepartment))],
    status: rollupStatus(changes.map((c) => c.status)),
    // Every change in a comparison gets the same decision, so any one will do.
    decision: changes.find((c) => c.approvals[0])?.approvals[0] ?? null,
  };
}

// ---------------------------------------------------------------------------
// Queries. Every one of them starts from organisationId taken from the session.
// ---------------------------------------------------------------------------

const MAX_ROWS = 200;

// One row per comparison that produced at least one change.
export async function listReviews(organisationId: string, rawFilters: unknown) {
  const f = reviewFilterSchema.parse(rawFilters);
  const range = dateRange(f.from, f.to);
  const rows = await prisma.comparison.findMany({
    where: {
      organisationId,
      status: 'COMPLETED',
      changes: { some: f.department ? { affectedDepartment: f.department } : {} },
      ...(f.projectId && { projectId: f.projectId }),
      ...(range && { createdAt: range }),
    },
    select: listSelect,
    orderBy: { createdAt: 'desc' },
    take: MAX_ROWS * 2,
  });

  const items = rows.map(toListItem);
  // Tab counts respect the project/department/date filters but not the status.
  const counts = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
  for (const i of items) counts[i.status] += 1;
  return { items: items.filter((i) => i.status === f.status).slice(0, MAX_ROWS), counts };
}

export async function getReview(organisationId: string, comparisonId: string) {
  const row = await prisma.comparison.findFirst({
    where: { id: comparisonId, organisationId, status: 'COMPLETED', changes: { some: {} } },
    select: {
      id: true,
      createdAt: true,
      createdBy: { select: { id: true, name: true } },
      project: { select: { id: true, name: true, description: true } },
      oldDocument: { select: { id: true, versionNumber: true, fileName: true, createdAt: true } },
      newDocument: { select: { id: true, versionNumber: true, fileName: true, createdAt: true } },
      changes: { select: reviewChangeSelect, orderBy: { position: 'asc' } },
    },
  });
  if (!row) throw notFound('Review not found');
  return {
    ...row,
    status: rollupStatus(row.changes.map((c) => c.status)),
    decision: row.changes.find((c) => c.approvals[0])?.approvals[0] ?? null,
  };
}

// The approved-change feed. The status filter is fixed in code, not a parameter,
// so no query string can make it return pending or rejected changes.
export async function listApproved(organisationId: string, rawFilters: unknown) {
  const f = approvedFilterSchema.parse(rawFilters);
  // For the feed, the date filter applies to when the change was approved.
  const approvedAt = dateRange(f.from, f.to);

  const rows = await prisma.change.findMany({
    where: {
      organisationId,
      status: 'APPROVED',
      ...(f.department && { affectedDepartment: f.department }),
      ...(f.changeType && { changeType: f.changeType }),
      ...(f.projectId && { comparison: { projectId: f.projectId } }),
      ...(approvedAt && { approvals: { some: { decision: 'APPROVED', createdAt: approvedAt } } }),
    },
    select: {
      ...reviewChangeSelect,
      comparison: {
        select: {
          project: { select: { id: true, name: true, description: true } },
          oldDocument: { select: { versionNumber: true } },
          newDocument: { select: { versionNumber: true } },
        },
      },
    },
    take: MAX_ROWS * 2,
  });

  return rows
    .map(({ comparison, approvals, createdAt: _createdAt, status: _status, ...c }) => {
      const approval = approvals[0];
      return {
        ...c,
        project: comparison.project,
        oldVersion: comparison.oldDocument.versionNumber,
        newVersion: comparison.newDocument.versionNumber,
        approvedAt: approval?.createdAt ?? null,
        approvedBy: approval?.reviewer ?? null,
        reviewerComment: approval?.comment ?? null,
      };
    })
    .sort((a, b) => (b.approvedAt?.getTime() ?? 0) - (a.approvedAt?.getTime() ?? 0))
    .slice(0, MAX_ROWS);
}

// ---------------------------------------------------------------------------
// The decision
// ---------------------------------------------------------------------------

// One decision covers every pending change of the comparison. There is no
// per-change decision anywhere in the API, so a partial approval is impossible.
export async function decideComparison(auth: { organisationId: string; userId: string }, comparisonId: string, body: unknown) {
  const input = decisionSchema.parse(body);

  // Ownership comes from the database, scoped to the session's organisation.
  const comparison = await prisma.comparison.findFirst({
    where: { id: comparisonId, organisationId: auth.organisationId, status: 'COMPLETED' },
    select: {
      createdById: true,
      project: { select: { name: true } },
      oldDocument: { select: { versionNumber: true } },
      newDocument: { select: { versionNumber: true } },
      changes: {
        orderBy: { position: 'asc' },
        select: { id: true, organisationId: true, status: true, affectedDepartment: true, fieldName: true, oldValue: true, newValue: true },
      },
    },
  });
  if (!comparison || comparison.changes.length === 0) throw notFound('Review not found');

  const pending = comparison.changes.filter((c) => c.status === 'PENDING');
  if (pending.length === 0) {
    throw new AppError(409, 'ALREADY_DECIDED', 'This update has already been decided and cannot be decided again.');
  }
  // Four-eyes rule: whoever generated the proposal cannot approve their own work.
  if (comparison.createdById === auth.userId) {
    throw forbidden('You cannot review an update from a comparison you started yourself.');
  }

  const reviewer = await prisma.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { name: true } });
  const pendingIds = pending.map((c) => c.id);

  await prisma.$transaction(async (tx) => {
    // Compare-and-set over the whole set: every change must still be PENDING.
    // If two reviewers (or two clicks) race, the loser matches fewer rows and
    // the transaction rolls back.
    const updated = await tx.change.updateMany({
      where: { id: { in: pendingIds }, organisationId: auth.organisationId, comparisonId, status: 'PENDING' },
      data: { status: input.decision },
    });
    if (updated.count !== pendingIds.length) {
      throw new AppError(409, 'ALREADY_DECIDED', 'This update was decided by someone else a moment ago.');
    }
    // Same transaction: one audit row per change, all or nothing.
    await tx.approval.createMany({
      data: pendingIds.map((changeId) => ({
        organisationId: auth.organisationId,
        changeId,
        reviewerId: auth.userId,
        decision: input.decision,
        comment: input.comment ?? null,
      })),
    });
    // Same transaction again. Departments are told only about approved changes;
    // the designer who started the comparison hears about either outcome.
    if (input.decision === 'APPROVED') {
      for (const c of pending) await notifyApproval(tx, { ...c, projectName: comparison.project.name });
    }
    await notifyDecision(tx, {
      organisationId: auth.organisationId,
      designerId: comparison.createdById,
      anchorChangeId: pendingIds[0],
      projectName: comparison.project.name,
      oldVersion: comparison.oldDocument.versionNumber,
      newVersion: comparison.newDocument.versionNumber,
      decision: input.decision,
      reviewerName: reviewer.name,
      comment: input.comment,
      changeCount: pendingIds.length,
    });
  });

  return getReview(auth.organisationId, comparisonId);
}
