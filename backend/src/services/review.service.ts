import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError, forbidden, notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { DEPARTMENTS } from './ai/types';
import { notifyApproval } from './notification.service';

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
      ctx.addIssue({ code: 'custom', path: ['comment'], message: 'A comment is required when rejecting a change' });
    }
  });

// Dates are interpreted as UTC days. `to` is inclusive of the whole day.
const startOfDay = (d: string) => new Date(`${d}T00:00:00.000Z`);
const endOfDay = (d: string) => new Date(`${d}T23:59:59.999Z`);
const dateRange = (from?: string, to?: string) =>
  from || to ? { ...(from && { gte: startOfDay(from) }), ...(to && { lte: endOfDay(to) }) } : undefined;

// ---------------------------------------------------------------------------
// Selects and mappers
// ---------------------------------------------------------------------------

const decisionSelect = {
  id: true,
  decision: true,
  comment: true,
  createdAt: true,
  reviewer: { select: { id: true, name: true } },
} as const;

const listSelect = {
  id: true,
  fieldName: true,
  changeType: true,
  oldValue: true,
  newValue: true,
  affectedDepartment: true,
  confidence: true,
  impactInferred: true,
  status: true,
  comparison: {
    select: {
      id: true,
      createdAt: true,
      project: { select: { id: true, name: true } },
      oldDocument: { select: { versionNumber: true } },
      newDocument: { select: { versionNumber: true } },
    },
  },
  approvals: { select: decisionSelect, orderBy: { createdAt: 'desc' }, take: 1 },
} satisfies Prisma.ChangeSelect;

type ListRow = Prisma.ChangeGetPayload<{ select: typeof listSelect }>;

function toListItem(row: ListRow) {
  const { comparison, approvals, ...change } = row;
  return {
    ...change,
    project: comparison.project,
    comparisonId: comparison.id,
    comparisonDate: comparison.createdAt,
    oldVersion: comparison.oldDocument.versionNumber,
    newVersion: comparison.newDocument.versionNumber,
    decision: approvals[0] ?? null,
  };
}

const detailSelect = {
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
  comparison: {
    select: {
      id: true,
      createdAt: true,
      createdBy: { select: { id: true, name: true } },
      project: { select: { id: true, name: true, description: true } },
      oldDocument: { select: { id: true, versionNumber: true, fileName: true, createdAt: true } },
      newDocument: { select: { id: true, versionNumber: true, fileName: true, createdAt: true } },
    },
  },
  approvals: { select: decisionSelect, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.ChangeSelect;

function toDetail(row: Prisma.ChangeGetPayload<{ select: typeof detailSelect }>) {
  const { comparison, approvals, ...change } = row;
  const { project, ...cmp } = comparison;
  return { ...change, project, comparison: cmp, history: approvals };
}

// ---------------------------------------------------------------------------
// Queries. Every one of them starts from organisationId taken from the session.
// ---------------------------------------------------------------------------

function baseWhere(
  organisationId: string,
  f: { projectId?: string; department?: (typeof DEPARTMENTS)[number]; from?: string; to?: string },
): Prisma.ChangeWhereInput {
  return {
    organisationId,
    ...(f.department && { affectedDepartment: f.department }),
    comparison: {
      ...(f.projectId && { projectId: f.projectId }),
      ...(dateRange(f.from, f.to) && { createdAt: dateRange(f.from, f.to) }),
    },
  };
}

const MAX_ROWS = 200;

export async function listReviews(organisationId: string, rawFilters: unknown) {
  const f = reviewFilterSchema.parse(rawFilters);
  const where = baseWhere(organisationId, f);

  const [rows, grouped] = await Promise.all([
    prisma.change.findMany({
      where: { ...where, status: f.status },
      select: listSelect,
      orderBy: [{ comparison: { createdAt: 'desc' } }, { position: 'asc' }],
      take: MAX_ROWS,
    }),
    // Tab counts respect the project/department/date filters but not the status.
    prisma.change.groupBy({ by: ['status'], where, _count: { _all: true } }),
  ]);

  const counts = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
  for (const g of grouped) counts[g.status] = g._count._all;
  return { items: rows.map(toListItem), counts };
}

export async function getReview(organisationId: string, id: string) {
  const row = await prisma.change.findFirst({ where: { id, organisationId }, select: detailSelect });
  if (!row) throw notFound('Change not found');
  return toDetail(row);
}

export async function getHistory(organisationId: string, id: string) {
  const row = await prisma.change.findFirst({
    where: { id, organisationId },
    select: { id: true, status: true, approvals: { select: decisionSelect, orderBy: { createdAt: 'asc' } } },
  });
  if (!row) throw notFound('Change not found');
  return { changeId: row.id, status: row.status, history: row.approvals };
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
    select: detailSelect,
    take: MAX_ROWS * 2,
  });

  return rows
    .map((r) => {
      const d = toDetail(r);
      const approval = d.history[0];
      return {
        id: d.id,
        fieldName: d.fieldName,
        changeType: d.changeType,
        oldValue: d.oldValue,
        newValue: d.newValue,
        oldEvidence: d.oldEvidence,
        newEvidence: d.newEvidence,
        affectedDepartment: d.affectedDepartment,
        businessImpact: d.businessImpact,
        suggestedAction: d.suggestedAction,
        impactInferred: d.impactInferred,
        confidence: d.confidence,
        uncertaintyNote: d.uncertaintyNote,
        project: d.project,
        oldVersion: d.comparison.oldDocument.versionNumber,
        newVersion: d.comparison.newDocument.versionNumber,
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

export async function decide(auth: { organisationId: string; userId: string }, changeId: string, body: unknown) {
  const input = decisionSchema.parse(body);

  // Ownership comes from the database, scoped to the session's organisation.
  const change = await prisma.change.findFirst({
    where: { id: changeId, organisationId: auth.organisationId },
    select: {
      id: true,
      organisationId: true,
      status: true,
      affectedDepartment: true,
      fieldName: true,
      oldValue: true,
      newValue: true,
      comparison: { select: { createdById: true, project: { select: { name: true } } } },
    },
  });
  if (!change) throw notFound('Change not found');

  if (change.status !== 'PENDING') {
    throw new AppError(409, 'ALREADY_DECIDED', `This change has already been ${change.status.toLowerCase()} and cannot be decided again.`);
  }
  // Four-eyes rule: whoever generated the proposal cannot approve their own work.
  if (change.comparison.createdById === auth.userId) {
    throw forbidden('You cannot review a change from a comparison you started yourself.');
  }

  await prisma.$transaction(async (tx) => {
    // Compare-and-set: the status only flips if it is still PENDING. If two
    // reviewers (or two clicks) race, exactly one update matches a row.
    const updated = await tx.change.updateMany({
      where: { id: changeId, organisationId: auth.organisationId, status: 'PENDING' },
      data: { status: input.decision },
    });
    if (updated.count !== 1) {
      throw new AppError(409, 'ALREADY_DECIDED', 'This change was decided by someone else a moment ago.');
    }
    // Same transaction: the audit row exists if and only if the status changed.
    await tx.approval.create({
      data: {
        organisationId: auth.organisationId,
        changeId,
        reviewerId: auth.userId,
        decision: input.decision,
        comment: input.comment ?? null,
      },
    });
    // Same transaction again: either the change is approved AND the relevant
    // users are notified, or neither happens. Rejections notify nobody.
    if (input.decision === 'APPROVED') {
      await notifyApproval(tx, { ...change, projectName: change.comparison.project.name });
    }
  });

  return getReview(auth.organisationId, changeId);
}
