import { Prisma, type Comparison } from '@prisma/client';
import { z } from 'zod';
import { AppError, notFound, unprocessable } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { validateAnalyses } from './ai/analysisSchema';
import { getChangeAnalyzer } from './ai';
import { AiError, type ChangeAnalysis } from './ai/types';
import { diffFields, type DetectedChange } from './comparison/documentDiff';
import { extractFields } from './comparison/fieldExtractor';

// A PROCESSING row older than this is assumed to belong to a crashed request
// and may be picked up again. Must be longer than the OpenAI timeout + retries.
const STALE_AFTER_MS = 3 * 60 * 1000;
// Cost guard: never send an unbounded number of changes to the model.
const MAX_CHANGES = 40;

export const compareRequestSchema = z.object({
  oldDocumentId: z.uuid(),
  newDocumentId: z.uuid(),
});

const docRef = { select: { id: true, versionNumber: true, fileName: true } } as const;

const listSelect = {
  id: true,
  projectId: true,
  status: true,
  attempts: true,
  errorCode: true,
  errorMessage: true,
  aiModel: true,
  promptTokens: true,
  completionTokens: true,
  latencyMs: true,
  unchangedFields: true,
  createdAt: true,
  completedAt: true,
  oldDocument: docRef,
  newDocument: docRef,
  createdBy: { select: { id: true, name: true } },
} as const;

const detailSelect = {
  ...listSelect,
  changes: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      fieldKey: true,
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
      // At most one row (one decision per change). Lets the Designer see who
      // decided and, for a rejection, why.
      approvals: {
        select: {
          decision: true,
          comment: true,
          createdAt: true,
          reviewer: { select: { id: true, name: true } },
        },
        take: 1,
      },
    },
  },
} satisfies Prisma.ComparisonSelect;

type Auth = { organisationId: string; userId: string };

async function loadDetail(organisationId: string, id: string) {
  const row = await prisma.comparison.findFirst({ where: { id, organisationId }, select: detailSelect });
  if (!row) throw notFound('Comparison not found');
  return row;
}

export async function getComparison(organisationId: string, id: string) {
  return loadDetail(organisationId, id);
}

export async function listComparisons(organisationId: string, projectId: string) {
  const project = await prisma.project.findFirst({ where: { id: projectId, organisationId }, select: { id: true } });
  if (!project) throw notFound('Project not found');
  const rows = await prisma.comparison.findMany({
    where: { projectId, organisationId },
    select: { ...listSelect, _count: { select: { changes: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(({ _count, ...c }) => ({ ...c, changeCount: _count.changes }));
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

export async function requestComparison(auth: Auth, projectId: string, body: unknown) {
  const { oldDocumentId, newDocumentId } = compareRequestSchema.parse(body);

  const project = await prisma.project.findFirst({
    where: { id: projectId, organisationId: auth.organisationId },
    select: { id: true },
  });
  if (!project) throw notFound('Project not found');

  if (oldDocumentId === newDocumentId) {
    throw unprocessable('SAME_DOCUMENT', 'Choose two different document versions to compare.');
  }

  // Scoped to the caller's organisation: a document from another organisation is
  // indistinguishable from one that does not exist.
  const docs = await prisma.document.findMany({
    where: { id: { in: [oldDocumentId, newDocumentId] }, organisationId: auth.organisationId },
    select: { id: true, projectId: true, versionNumber: true },
  });
  const oldDoc = docs.find((d) => d.id === oldDocumentId);
  const newDoc = docs.find((d) => d.id === newDocumentId);
  if (!oldDoc || !newDoc) throw notFound('Document not found');

  if (oldDoc.projectId !== projectId || newDoc.projectId !== projectId) {
    throw unprocessable('DOCUMENTS_NOT_IN_PROJECT', 'Both documents must belong to this project.');
  }
  if (newDoc.versionNumber <= oldDoc.versionNumber) {
    throw unprocessable('INVALID_VERSION_ORDER', 'The "new" document must be a later version than the "old" one.');
  }

  // One comparison per document pair. If it already exists, reuse it.
  let existing = await prisma.comparison.findUnique({
    where: { oldDocumentId_newDocumentId: { oldDocumentId, newDocumentId } },
  });

  if (!existing) {
    let created: Comparison | null = null;
    try {
      created = await prisma.comparison.create({
        data: {
          organisationId: auth.organisationId,
          projectId,
          oldDocumentId,
          newDocumentId,
          createdById: auth.userId,
          status: 'PROCESSING',
          attempts: 1,
        },
      });
    } catch (err) {
      // Two identical requests raced: the unique constraint let only one create the row.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
      existing = await prisma.comparison.findUnique({
        where: { oldDocumentId_newDocumentId: { oldDocumentId, newDocumentId } },
      });
      if (!existing) throw err;
    }
    if (created) {
      return { comparison: await processComparison(created.id, auth.organisationId, 1), created: true };
    }
  }

  return { comparison: await resume(existing!, auth.organisationId), created: false };
}

export async function retryComparison(auth: Auth, comparisonId: string) {
  const existing = await prisma.comparison.findFirst({
    where: { id: comparisonId, organisationId: auth.organisationId },
  });
  if (!existing) throw notFound('Comparison not found');
  return resume(existing, auth.organisationId);
}

// Decides what to do with a comparison that already exists.
async function resume(existing: Comparison, organisationId: string) {
  if (existing.status === 'COMPLETED') return loadDetail(organisationId, existing.id); // idempotent

  // Atomically take ownership of a FAILED (or abandoned) comparison. Only one
  // concurrent caller can win this update.
  const claimed = await prisma.comparison.updateMany({
    where: {
      id: existing.id,
      organisationId,
      OR: [
        { status: 'FAILED' },
        { status: 'PROCESSING', updatedAt: { lt: new Date(Date.now() - STALE_AFTER_MS) } },
      ],
    },
    data: { status: 'PROCESSING', attempts: { increment: 1 }, errorCode: null, errorMessage: null, completedAt: null },
  });
  if (claimed.count !== 1) {
    const current = await loadDetail(organisationId, existing.id);
    if (current.status === 'COMPLETED') return current;
    throw new AppError(409, 'COMPARISON_IN_PROGRESS', 'This comparison is already being processed. Please wait a moment.');
  }

  const row = await prisma.comparison.findUniqueOrThrow({ where: { id: existing.id }, select: { attempts: true } });
  return processComparison(existing.id, organisationId, row.attempts);
}

// ---------------------------------------------------------------------------
// The pipeline: extract -> diff -> AI analysis -> validate -> save atomically
// ---------------------------------------------------------------------------

class ComparisonFailure extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

// `attempt` identifies this run. Every write below is conditional on it, so a
// slow, abandoned run can never overwrite the result of a newer one.
async function processComparison(comparisonId: string, organisationId: string, attempt: number) {
  try {
    await run(comparisonId, organisationId, attempt);
  } catch (err) {
    await markFailed(comparisonId, attempt, err);
  }
  return loadDetail(organisationId, comparisonId);
}

async function run(comparisonId: string, organisationId: string, attempt: number) {
  const comparison = await prisma.comparison.findFirstOrThrow({
    where: { id: comparisonId, organisationId },
    select: {
      oldDocument: { select: { versionNumber: true, content: true } },
      newDocument: { select: { versionNumber: true, content: true } },
      project: { select: { name: true } },
    },
  });
  const { oldDocument, newDocument } = comparison;

  // 1. Deterministic facts. No AI involved.
  const oldFields = extractFields(oldDocument.content);
  const newFields = extractFields(newDocument.content);
  for (const [label, fields] of [
    [`version ${oldDocument.versionNumber}`, oldFields],
    [`version ${newDocument.versionNumber}`, newFields],
  ] as const) {
    if (fields.length === 0) {
      throw new ComparisonFailure(
        'UNSUPPORTED_DOCUMENT_STRUCTURE',
        `No "Field: value" statements were found in ${label}, so it cannot be compared yet. Briefs should list fields such as "Entrance facade: limestone."`,
      );
    }
  }
  const { changes, unchanged } = diffFields(oldFields, newFields);
  assertEvidence(changes, oldDocument.content, newDocument.content);

  // 2. Nothing changed: finish without spending an AI call.
  if (changes.length === 0) {
    await complete(comparisonId, organisationId, attempt, { changes, unchanged, analyses: new Map() });
    return;
  }
  if (changes.length > MAX_CHANGES) {
    throw new ComparisonFailure(
      'TOO_MANY_CHANGES',
      `${changes.length} differences were found; the limit for one comparison is ${MAX_CHANGES}.`,
    );
  }

  // 3. AI interprets the facts. Its output is untrusted until validated.
  const started = Date.now();
  const response = await getChangeAnalyzer().analyze({ projectName: comparison.project.name, changes });
  const latencyMs = Date.now() - started;
  const analyses = validateAnalyses(response.raw, changes);

  // 4. Save everything or nothing.
  await complete(comparisonId, organisationId, attempt, {
    changes,
    unchanged,
    analyses,
    meta: { aiModel: response.model, promptTokens: response.promptTokens, completionTokens: response.completionTokens, latencyMs },
  });
}

// Every change must quote the real document text on each side it exists.
// Whitespace is normalised because evidence from a wrapped PDF line is shown joined.
const squash = (s: string) => s.replace(/\s+/g, ' ');

function assertEvidence(changes: DetectedChange[], oldContent: string, newContent: string) {
  const oldText = squash(oldContent);
  const newText = squash(newContent);
  for (const c of changes) {
    const oldOk = c.changeType === 'ADDED' ? c.oldEvidence === null : !!c.oldEvidence && oldText.includes(squash(c.oldEvidence));
    const newOk = c.changeType === 'REMOVED' ? c.newEvidence === null : !!c.newEvidence && newText.includes(squash(c.newEvidence));
    if (!oldOk || !newOk) {
      throw new ComparisonFailure('EVIDENCE_MISMATCH', `Supporting evidence for "${c.fieldName}" could not be verified against the documents.`);
    }
  }
}

async function complete(
  comparisonId: string,
  organisationId: string,
  attempt: number,
  r: {
    changes: DetectedChange[];
    unchanged: { field: string; value: string }[];
    analyses: Map<string, ChangeAnalysis>;
    meta?: { aiModel?: string; promptTokens?: number; completionTokens?: number; latencyMs?: number };
  },
) {
  await prisma.$transaction(async (tx) => {
    // Claim the right to finish: only if this run is still the current one.
    const claimed = await tx.comparison.updateMany({
      where: { id: comparisonId, organisationId, status: 'PROCESSING', attempts: attempt },
      data: {
        status: 'COMPLETED',
        unchangedFields: r.unchanged,
        completedAt: new Date(),
        errorCode: null,
        errorMessage: null,
        aiModel: r.meta?.aiModel ?? null,
        promptTokens: r.meta?.promptTokens ?? null,
        completionTokens: r.meta?.completionTokens ?? null,
        latencyMs: r.meta?.latencyMs ?? null,
      },
    });
    if (claimed.count !== 1) {
      throw new ComparisonFailure('SUPERSEDED', 'This run was superseded by a newer one.');
    }

    await tx.change.createMany({
      data: r.changes.map((c, position) => {
        const a = r.analyses.get(c.fieldKey)!;
        return {
          organisationId,
          comparisonId,
          position,
          fieldKey: c.fieldKey,
          fieldName: c.fieldName,
          changeType: c.changeType,
          // Facts: from the deterministic diff only.
          oldValue: c.oldValue,
          newValue: c.newValue,
          oldEvidence: c.oldEvidence,
          newEvidence: c.newEvidence,
          // Interpretation: from the validated AI analysis.
          affectedDepartment: a.affectedDepartment,
          businessImpact: a.businessImpact,
          suggestedAction: a.suggestedAction,
          impactInferred: a.impactInferred,
          confidence: a.confidence,
          uncertaintyNote: a.uncertaintyNote,
          status: 'PENDING' as const, // never anything else here; approval is a separate, reviewer-only step
        };
      }),
    });
  });
}

async function markFailed(comparisonId: string, attempt: number, err: unknown) {
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong while comparing these versions. Please retry.';

  if (err instanceof AiError || err instanceof ComparisonFailure) {
    code = err.code;
    message = err.message;
  } else {
    console.error('[comparison] unexpected failure', err);
  }
  if (code === 'SUPERSEDED') return; // a newer run owns the row now

  try {
    await prisma.comparison.updateMany({
      where: { id: comparisonId, status: 'PROCESSING', attempts: attempt },
      data: { status: 'FAILED', errorCode: code, errorMessage: message },
    });
  } catch (dbErr) {
    // Leave it PROCESSING; it becomes retryable once it goes stale.
    console.error('[comparison] could not record failure', dbErr);
  }
}
